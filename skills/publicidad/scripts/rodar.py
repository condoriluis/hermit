"""rodar.py — de un `publicidad.json` con `planos` a `out/publicidad-<nombre>.mp4`. Lo llama `hacer.py`; un proyecto de antes, con
`escenas`, sigue allí.

Primero lo comprueba todo (`afirma.py`); luego la voz y su transcripción, los segundos de cada plano en el pulso de la música, el
material con su licencia, la edición (`components/anuncio.py`), la música compuesta para ese largo (`components/tema.py`), la
mezcla, el render, la portada y la comprobación del archivo.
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
import hermit  # noqa: E402,F401 — dice qué paquete falta
import anuncio  # noqa: E402
import aspecto  # noqa: E402
import cambiados  # noqa: E402
import candado  # noqa: E402
import efectos  # noqa: E402
import monetizar  # noqa: E402
import plantilla  # noqa: E402
import tema  # noqa: E402
from afirma import con_la_voz, revisar  # noqa: E402
from bancos import Falla, fuentes_md, traer_items  # noqa: E402
from comp import FPS  # noqa: E402
from disco import guardar_json  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from mezcla import ganancia, mezclar, volumen_de_musica  # noqa: E402
from momentos import Reloj, hoja, segmentos_de  # noqa: E402
from narracion import MUSICA, corregir, la_voz  # noqa: E402
from partes import dibujar  # noqa: E402
from pistas import a_public, duracion_wav  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
# Quién hizo la portada.png: la del estilo se rehace en cada corrida; una puesta a mano se queda.
DE = "publicidad"
# Con `sonido: ambos`, la canción va a tantos LU por debajo de la voz, y no a los de siempre.
CANCION = 5.0


def poner_plantilla(proyecto: Path) -> None:
    """Un proyecto creado antes de los `planos` trae una plantilla que no sabe de su portada: entra la de ahora y la suya queda
    en `work/`. Una que ya sabe no se toca: alguien pudo cambiarla a mano."""
    if plantilla.al_dia(proyecto, SKILL, "Publicidad.tsx") or (proyecto / "src" / "portada.ts").exists():
        return
    antes, n = proyecto / "work" / "plantilla-antes", 1
    while antes.exists():
        n += 1
        antes = antes.with_name(f"plantilla-antes-{n}")
    antes.mkdir(parents=True)
    for f in sorted((SKILL / "plantilla" / "src").glob("*.ts*")):
        if (proyecto / "src" / f.name).exists():
            shutil.copy2(proyecto / "src" / f.name, antes / f.name)
        shutil.copy2(f, proyecto / "src" / f.name)
    print(f"  la plantilla del proyecto era de antes: ya es la de ahora (la suya quedó en work/{antes.name}/)", flush=True)


def anotar_fuentes(proyecto: Path, registro: dict, usadas: list[str], imagenes: dict, musica: str | None) -> None:
    """FUENTES.md: la licencia de lo que se bajó, de quién es cada imagen que ya estaba y de dónde sale la música."""
    archivo = proyecto / "FUENTES.md"
    archivo.unlink(missing_ok=True)
    fuentes_md(proyecto, registro)
    propias = [f"| `{r}` | {imagenes[r].replace('|', '/')} |" for r in dict.fromkeys(usadas) if r in imagenes]
    antes = archivo.read_text(encoding="utf-8") + "\n" if archivo.exists() else "# Fuentes\n\n"
    if propias:
        antes += "| Imagen del proyecto | De quién es |\n|---|---|\n" + "\n".join(propias) + "\n\n"
    antes += f"Música: {musica}, puesta por el usuario.\n" if musica else "Música y efectos: compuestos para este anuncio por la skill, sin muestras de nadie.\n"
    archivo.write_text(antes, encoding="utf-8", newline="\n")


def sonar(proyecto: Path, voz: Path | None, musica: Path, suya: bool, cues: list, total: float, modo: str) -> dict:
    """La mezcla en `public/sonido.wav` y sus pistas por separado para el monitor. La música compuesta no lleva fundidos (empieza y
    acaba sola); la del usuario (`suya`) se apaga al final, que es donde la corta el anuncio."""
    if voz:
        volumen = volumen_de_musica(voz, musica, CANCION if modo == "ambos" else 8.0)
        baja = ganancia(voz, total + 6, .22 if modo == "ambos" else .30)  # con 6 s de más: su fundido de salida queda fuera
    else:
        volumen, baja = 1.0, [1.0] * (int(total * 20) + 2)
    n = int(total * 20) + 2
    # `ganancia` entra en dos segundos y medio: aquí la música abre el anuncio desde el primer cuadro.
    curva = [round(min(1.0, g / min(1.0, max(k * .05, .05) / 2.5)) if k * .05 < 2.5 else g, 4) for k, g in enumerate(baja[:n])]
    if voz:
        curva[0] = curva[1]
    if suya:
        curva = [round(g * min(1.0, max(0.0, total - k * .05) / 1.6), 4) for k, g in enumerate(curva)]
    cruda, lista = proyecto / "revision" / "mezcla.wav", proyecto / "public" / "sonido.wav"
    if voz:
        mezclar(voz, total, cruda, cues, musica, volumen, curva)
    else:
        silencio = proyecto / "revision" / "_silencio.wav"
        ffmpeg("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", f"{total:.3f}", str(silencio))
        mezclar(silencio, total, cruda, cues, musica, volumen, curva)
        silencio.unlink()
    # --pico -1.4: el AAC del final sube el pico unas décimas.
    subprocess.run(["node", str(BASE / "masterizar.mjs"), str(cruda), str(lista), "--pico", "-1.4"], check=True)
    cruda.unlink()

    final, pistas = round(total * FPS), {}
    if voz:
        rel = a_public(voz, "voz", proyecto)
        pistas["voz"] = {"src": rel, "desde": 0, "hasta": min(final, round(duracion_wav(proyecto / "public" / rel) * FPS)), "volumen": 1.0}
    pistas["musica"] = {"src": a_public(musica, "musica", proyecto), "desde": 0, "hasta": final, "volumen": volumen, "ganancia": curva}
    pistas["sfx"] = []
    for t, archivo, g in cues:
        rel, desde = a_public(archivo, archivo.stem, proyecto), max(0, round(t * FPS))
        if desde < final:
            pistas["sfx"].append({"src": rel, "desde": desde, "hasta": min(final, desde + max(1, round(duracion_wav(proyecto / "public" / rel) * FPS))), "volumen": g})
    return pistas


def portada(proyecto: Path, datos: dict, marca: dict, formato: str, video: Path, archivos: list) -> Path:
    """`portada.png`: la que dejaron el usuario o el agente, o la del estilo, con el producto y lo primero que se lee. En vertical
    es además el primer cuadro del video; en horizontal, la miniatura de 1280×720 (PORTADA.md)."""
    png, ficha = proyecto / "portada.png", proyecto / "portada.json"
    try:
        nuestra = json.loads(ficha.read_text(encoding="utf-8")).get("de") == DE
    except (OSError, ValueError, AttributeError):
        nuestra = False
    if nuestra or not png.exists():
        anuncio.armar_portada(proyecto, formato, datos, marca, archivos)
        tmp = proyecto / "out" / "_portada.mp4"
        subprocess.run(["node", str(BASE / "render.cjs"), str(tmp), "--id=Portada", "--muted", "--pixel-format=yuv420p", "--color-space=bt709", "--crf=4"], cwd=proyecto, check=True)
        ffmpeg("-i", str(tmp), "-frames:v", "1", *(["-vf", "scale=1280:720:flags=lanczos"] if formato == "horizontal" else []), "-update", "1", str(png))
        tmp.unlink(missing_ok=True)
        d = aspecto.DIRECCIONES[datos["direccion"]]
        guardar_json(ficha, {"version": 1, "de": DE, "propuesto": anuncio.titulo_de_portada(datos, marca)["titular"],
                             "fuente": f"public/assets/pub/fonts/{aspecto.FUENTES[d['titulo']][0]}", "color": aspecto.tonos(datos["direccion"], marca)["letra"]})
    if formato == "vertical":
        subprocess.run(["node", str(BASE / "portada.mjs"), str(video), str(png)], cwd=proyecto, check=True)
    return png


def limpiar(proyecto: Path) -> None:
    """El proyecto entregado se queda con el video, lo que lo hizo y lo que el Editor necesita. `node_modules` es un enlace
    compartido: no se cruza."""
    for d in ("out/tmp", "out/partes"):
        shutil.rmtree(proyecto / d, ignore_errors=True)
    for f in (proyecto / "out").glob("_*"):
        f.unlink(missing_ok=True)
    for carpeta in ("fuentes", "public", "revision"):
        for f in (proyecto / carpeta).rglob("*.huella"):
            f.unlink(missing_ok=True)


def rodar(proyecto: Path, datos: dict, marca: dict, formato: str | None = None, nombre: str | None = None, revisa: bool = False) -> None:
    formato = formato or datos.get("formato") or "vertical"
    if formato not in FORMATOS:
        sys.exit('✗ publicidad.json: `formato` es "vertical" u "horizontal"')
    leido = revisar(proyecto, datos, marca, formato)
    if leido["errores"]:
        sys.exit("✗ publicidad.json:\n  " + "\n  ".join(leido["errores"]))
    for aviso in leido["avisos"]:
        print(f"· Aviso: {aviso}", flush=True)
    if revisa:
        monetizar.comprobar(proyecto, datos, formato == "vertical", respiro=anuncio.COLA)
        print("✓ publicidad.json bien: ya puedes lanzar hacer.py de fondo")
        return

    reloj = Reloj(proyecto)
    ancho, alto = FORMATOS[formato]
    modo = datos.get("sonido", "voz")
    for d in ("revision", "out", "public", "work"):
        (proyecto / d).mkdir(exist_ok=True)
    poner_plantilla(proyecto)
    propia = next((proyecto / p for p in MUSICA if (proyecto / p).exists()), None)
    if modo != "voz" and not propia:
        sys.exit(f'✗ `sonido` es "{modo}" y falta la canción en public/musica.mp3 (o musica.mp3/.wav)')

    voz, segmentos = None, []
    if modo == "musica":
        reloj.paso("música…")
        largo = duracion(propia)
        if datos["planos"][-1]["t"] >= largo - 1:
            sys.exit(f"✗ el cierre entra en {datos['planos'][-1]['t']:g} s y la canción dura {largo:.1f}")
        total = min(largo, max(leido["dura"][1], datos["planos"][-1]["t"] + 3))
    else:
        reloj.paso("voz…")
        voz = la_voz(proyecto)
        monetizar.comprobar(proyecto, datos, formato == "vertical", voz=voz, respiro=anuncio.COLA)
        reloj.paso("transcripción…")
        segmentos = corregir(segmentos_de(voz, proyecto / "revision" / "transcripcion.json", transcribir, reloj), datos.get("corrige"))
        total = (segmentos[-1]["end"] if segmentos else duracion(voz)) + anuncio.COLA

    reloj.paso("planos…")
    planos, _ = anuncio.cronometrar(datos, segmentos, total)
    malos, avisos = con_la_voz(planos, total, leido["dura"], anuncio.COLA if voz else 0)
    for aviso in avisos:
        print(f"· Aviso: {aviso}", flush=True)
    if malos and voz:
        sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(malos))

    reloj.paso("material…")
    registro: dict = {}
    pedidos = [[i for _, i in anuncio.fotos_de(datos, p)] for p in datos["planos"]]
    de_portada = [i for _, i in anuncio.fotos_de(datos, anuncio.plano_de_portada(datos, marca))]
    casa = proyecto / "fuentes" / "material"
    casa.mkdir(parents=True, exist_ok=True)
    try:
        archivos = [traer_items(proyecto, p, k, casa, registro) for k, p in enumerate(pedidos)]
        suyos = traer_items(proyecto, de_portada, len(pedidos), casa, registro)
    except Falla as f:
        sys.exit(f"✗ {f}")
    anotar_fuentes(proyecto, registro, [str(i.get("foto", i.get("clip"))) for p in pedidos for i in p], leido["imagenes"], propia.name if propia else None)

    reloj.paso("edición…")
    r, compas = anuncio.montar(datos, marca, archivos, proyecto, formato, total, segmentos)

    reloj.paso("sonido…")
    if propia:
        musica = propia
    else:
        cortes = [p["t0"] for p in planos[1:]]
        musica = efectos.escribir(tema.componer(datos["direccion"], total, compas, cortes, cortes[-1], segmentos[-1]["end"] if segmentos else total - 2, str(datos.get("titulo") or marca["nombre"])),
                                  proyecto / "fuentes" / "tema.wav")
    pistas = sonar(proyecto, voz, musica, bool(propia), efectos.en_orden(r.cues, proyecto / "work" / "efectos"), total, modo)
    anuncio.guardar(proyecto, r, datos, pistas)
    # Las fotos y los clips que el usuario puso desde el Editor: si falta uno se para aquí, y FUENTES.md los nombra.
    cambiados.al_dia(proyecto)

    reloj.paso("render…")
    nombre = nombre or re.sub(r"^publicidad-", "", proyecto.name)
    mudo, tmp, final = (proyecto / "out" / f for f in (f"_publicidad-{nombre}-video.mp4", f"_publicidad-{nombre}.mp4", f"publicidad-{nombre}.mp4"))
    candado.tomar(proyecto)
    try:
        comprobar_disco(proyecto)
        dibujar(proyecto, mudo, "Publicidad", cuadros=SKILL / "scripts" / "cuadros_render.cjs")
        ffmpeg("-i", str(mudo), "-i", str(proyecto / "public" / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
               "-movflags", "+faststart", str(tmp))
        os.replace(tmp, final)
        reloj.paso("portada…")
        png = portada(proyecto, datos, marca, formato, final, suyos)
    finally:
        candado.soltar(proyecto)

    reloj.paso("comprobación…")
    c = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(final), "--tamano", f"{ancho}x{alto}", "--negro-ok"], capture_output=True, text=True, encoding="utf-8")
    print(c.stdout or c.stderr, flush=True)
    mira = [hoja(final, proyecto / "revision" / "hoja.png", cada=max(1.0, total / 40)), png]
    limpiar(proyecto)
    if c.returncode or "✘" in c.stdout:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    monetizar.comprobar(proyecto, datos, formato == "vertical", video=final)
    if any(v.get("revisar") for v in registro.values()):
        print("  Derechos por revisar (FUENTES.md): díselo al usuario.", flush=True)
    reloj.listo(final, mira)
