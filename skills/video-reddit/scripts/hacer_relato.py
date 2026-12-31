"""hacer_relato.py — una Historia narrada con su mundo, del proyecto a `out/reddit-<nombre>.mp4`. La llama `hacer.py`.

`components/relato.py` dice qué pasa y lo dibuja, `revisa_relato.py` lo comprueba, `sonidos.py` hace cómo suena y
`portada_relato.py`, su portada. Deja también `descripcion.txt` (qué es la historia, de dónde sale y, en la larga, sus
capítulos) y `capitulos.txt`.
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
sys.path.append(str(SKILL / "scripts"))
sys.path.append(str(SKILL / "components"))
sys.path.append(str(BASE))

import cambiados  # noqa: E402
import candado  # noqa: E402
import dibujos  # noqa: E402
import escenas as antes  # noqa: E402
import monetizar  # noqa: E402
import narracion  # noqa: E402
import plantilla  # noqa: E402
import portada as de_portada  # noqa: E402
import portada_relato  # noqa: E402
import relato  # noqa: E402
import revisa_relato as revisa  # noqa: E402
import sonidos  # noqa: E402
import variedad  # noqa: E402
from bancos import Falla, fuentes_md, traer_items  # noqa: E402
from capitulos import VOZ, escribir, guion_mal, rango, voz_mal  # noqa: E402
from disco import guardar_json  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from momentos import Reloj, anclar, errores_mojibake, hoja, palabras_de, parar, segmentos_de, texto_guion, tiempos_de_escenas  # noqa: E402
from partes import dibujar  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_tiempo  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
LETRAS = SKILL.parent / "video-base" / "assets" / "fonts"

EJEMPLO = """{
  "mundo": { "personajes": { "Marta": { "pelo": "melena", "color_pelo": "castano", "prenda": "abrigo", "color": "verde" } } },
  "formato": "vertical", "version": "corta", "origen": "ficcion", "tono": "noche",
  "portada_titulo": "La llave del vecino", "gancho": "Mi vecino me dejó una llave", "cierre": "Nunca la devolví",
  "escenas": [
    { "palabra": "Mi vecino", "trato": "persona", "en": "recibidor", "luz": "noche", "quien": [{ "es": "Marta", "donde": "centro", "entra": "derecha" }] },
    { "palabra": "una llave", "trato": "objeto", "dibujo": "llave", "manos": "Marta" }
  ]
}"""


def version_de(datos: dict) -> str:
    return "larga" if datos.get("version") == "larga" else "corta"


def estimado(datos: dict, texto: str, ancho: int, alto: int) -> tuple[relato.Plan | None, list[str]]:
    """El plan con los segundos que da el guion, a VOZ palabras por segundo, y las `palabra` que no están en él."""
    dichas, crudas = palabras_de(texto), [p for p in texto.split() if palabras_de(p)]
    lista = relato.anclas(datos["escenas"])
    sitios, malos = anclar(lista, dichas, "el guion")
    if malos:
        return None, [re.sub(r"^\w+ (\d+)", lambda m: _cual(lista[int(m[1]) - 1]), x) for x in malos]
    total = len(dichas) / VOZ
    escenas = relato.con_tiempos(datos["escenas"], [{**a, "t0": i / VOZ} for a, i in zip(lista, sitios)], total)
    return relato.Plan(datos, escenas, relato.frases_de([(k / VOZ, p) for k, p in enumerate(crudas)]), total, ancho, alto), []


def _cual(a: dict) -> str:
    extra = f" plano {a['_p'] + 1}" if "_p" in a else f" mensaje {a['_j'] + 1}" if "_j" in a else ""
    return f"escena {a['_k'] + 1}{extra}"


def leer(de_siempre, proyecto: Path, formato_pedido: str | None) -> tuple[dict, str, relato.Plan | None, list[str]]:
    """Todo lo que se sabe sin red ni voz: (escenas.json, formato, el plan estimado, lo que falla)."""
    errores: list[str] = []
    de_siempre.leer("fuentes/historia.md", errores, "de dónde sale la historia y sus hechos (quién, qué, cuándo, cómo acaba)")
    de_siempre.leer("guion.md", errores, "lo que se narra")
    archivo = proyecto / "escenas.json"
    if not archivo.exists():
        return {}, "vertical", None, [*errores, f"falta escenas.json: quién sale (`mundo`) y qué se ve en cada parte. Así:\n{EJEMPLO}"]
    try:
        datos = json.loads(archivo.read_text(encoding="utf-8-sig"))
    except ValueError as e:
        return {}, "vertical", None, [*errores, f"escenas.json no es JSON: {e}"]
    if not isinstance(datos, dict):
        return {}, "vertical", None, [*errores, f"escenas.json no es un objeto. Así:\n{EJEMPLO}"]
    errores += errores_mojibake(datos, "escenas.json")
    formato = formato_pedido or datos.get("formato", "vertical")
    if formato not in FORMATOS:
        return datos, "vertical", None, [*errores, f'`formato` «{formato}»: va "vertical" u "horizontal"']
    datos["post"] = de_siempre.leer_post_real(str(datos.get("origen")), errores)
    errores += monetizar.mal_escrito(datos)
    forma = revisa.forma(datos, proyecto, *FORMATOS[formato], con_post=bool(datos["post"]))
    errores += forma
    if not (proyecto / "guion.md").exists():
        return datos, formato, None, errores
    texto = texto_guion(proyecto)
    dichas = palabras_de(texto)
    if datos.get("origen") == "hilo":
        hilo = de_siempre.leer("fuentes/tema/post.md", errores, "el texto del hilo real, para contarlo con tus palabras y no leerlo tal cual")
        if igual := de_siempre.copiadas(dichas, palabras_de(hilo)):
            errores.append(f"guion.md lee el hilo tal cual («{igual}…»): cuéntalo con tus palabras y con tu punto de vista")
    version = version_de(datos)
    errores += guion_mal(len(dichas), rango(datos, version), f"la versión {version}")
    if forma:
        return datos, formato, None, errores
    plan, malos = estimado(datos, texto, *FORMATOS[formato])
    return datos, formato, plan, errores + malos + (revisa.ritmo(plan, version) if plan else [])


def avisar(de_siempre, proyecto: Path, datos: dict) -> None:
    """Lo que no para el video y conviene saber: en qué se parece a los de al lado, y qué tiene que decir la descripción."""
    for aviso in variedad.avisos(proyecto, "escenas.json", revisa.huella, revisa.EJES):
        print(f"· Aviso: {aviso}")
    if datos.get("aspecto_fijo") is not True and (iguales := de_siempre.mismo_tono(datos["tono"])):
        print(f"  Ojo: {', '.join(iguales[:3])} ya usa el tono «{datos['tono']}»: si las historias no se parecen, dale otro a esta")


def describir(proyecto: Path, datos: dict, entradas: list[tuple[float, str]], total: float) -> None:
    """`descripcion.txt`, listo para pegar, y `capitulos.txt` en la larga."""
    for aviso in escribir(proyecto, entradas, datos.get("gancho") or datos["portada_titulo"], total):
        print(f"· Aviso: {aviso}", flush=True)
    capitulos = (proyecto / "capitulos.txt").read_text(encoding="utf-8") if entradas else ""
    (proyecto / "descripcion.txt").write_text(revisa.descripcion(datos, capitulos), encoding="utf-8", newline="\n")


def poner_portada(de_siempre, proyecto: Path, final: Path, datos: dict, plan: relato.Plan, formato: str) -> Path:
    """La que dejó el agente o la del estilo. En vertical va de primer cuadro; en horizontal es la miniatura, aparte."""
    img = de_siempre.primer("portada.png", "public/portada.png", "portada/portada.png", "portada/portada.jpg")
    suya = img is None or (img == proyecto / "portada.png" and img.with_suffix(".json").exists()
                           and json.loads(img.with_suffix(".json").read_text(encoding="utf-8")).get("mundo") is True)
    if suya:
        img, tono, temporal = proyecto / "portada.png", datos["tono"], proyecto / "revision" / "_portada"
        k = portada_relato.elegir(plan)
        temporal.mkdir(parents=True, exist_ok=True)
        try:
            (temporal / "portada.html").write_text(portada_relato.pagina(plan, proyecto / "public" / "assets" / "reddit" / "fonts"), encoding="utf-8")
            subprocess.run(["node", str(SKILL / "scripts" / "pagina.mjs"), str(temporal / "portada.html"), str(img), *map(str, de_portada.MEDIDAS[formato])], check=True)
        finally:
            shutil.rmtree(temporal, ignore_errors=True)
        e = plan.escenas[k]
        # Para que el Editor parta de este título, con la letra del tono y sin contorno.
        guardar_json(img.with_suffix(".json"), {
            "version": 1, "propuesto": datos["portada_titulo"], "t": round((e["t0"] + e["t1"]) / 2, 2), "contorno": 0,
            "fuente": (LETRAS / antes.VESTIDO[tono]["letra"][1]).as_posix(), "color": dibujos.TONOS[tono]["voz"],
            "resaltar": de_portada.renglones(datos["portada_titulo"], tono, formato)[0][-1], "mundo": True})
    if formato == "vertical":
        subprocess.run(["node", str(BASE / "portada.mjs"), str(final), str(img)], check=False)
    return img


def hacer(de_siempre, proyecto: Path, formato_pedido: str | None, nombre: str | None, solo_revisa: bool) -> None:
    """`de_siempre` es el módulo `hacer`, que se pasa él mismo: si este lo importara, se llamarían en círculo."""
    datos, formato, plan, errores = leer(de_siempre, proyecto, formato_pedido)
    voz = de_siempre.buscar_voz()
    if not voz and not solo_revisa:
        errores.append("falta la voz en fuentes/voz/*.wav (VOZ.md de video-base)")
    parar(errores, "Historia narrada")
    version, vertical = version_de(datos), formato == "vertical"
    if version == "corta":
        monetizar.comprobar(proyecto, datos, vertical, voz=voz, palabras=len(palabras_de(texto_guion(proyecto))), respiro=relato.COLA)
    avisar(de_siempre, proyecto, datos)
    if solo_revisa:
        entradas = [(e["t0"], e["titulo"]) for e in plan.escenas if e["trato"] == "capitulo"]
        describir(proyecto, datos, entradas, plan.dur)
        print(f"✓ revisión: la historia está completa: unos {plan.dur:.0f} s en {len(plan.tramos)} escenarios" + ("" if voz else "; falta la voz en fuentes/voz/")
              + ("; ya puedes lanzar hacer.py de fondo" if voz else ""))
        print("  descripcion.txt ya dice de dónde sale la historia" + (": es ficción, y en el video no se dice; deja esa línea al publicar" if datos["origen"] == "ficcion" else ""))
        return

    ancho, alto = FORMATOS[formato]
    reloj = Reloj(proyecto)
    revision, out_dir, publico = proyecto / "revision", proyecto / "out", proyecto / "public"
    for carpeta in (revision, out_dir, publico):
        carpeta.mkdir(exist_ok=True)

    # 1. La voz y lo que dijo: en qué segundo pasa cada cosa
    reloj.paso("voz…")
    voz = narracion.la_voz(proyecto)
    total = duracion(voz)
    reloj.nota("voz", f"{total:.1f} s")
    reloj.paso("transcripción…")
    segmentos = segmentos_de(voz, revision / "transcripcion.json", transcribir, reloj)
    reloj.paso("escenas…")
    escenas = relato.con_tiempos(datos["escenas"], tiempos_de_escenas(relato.anclas(datos["escenas"]), segmentos, total), total)
    dichas = palabras_tiempo(segmentos, 0.0)
    plan = relato.Plan(datos, escenas, relato.frases_de([(a, t) for a, _, t in dichas]), total, ancho, alto)
    parar(voz_mal(total, rango(datos, version), f"la versión {version}") + revisa.ritmo(plan, version, estimado=False), "escenas.json, con los tiempos de la voz")

    # 2. El material del usuario o de los bancos, si alguna escena lo lleva
    reloj.paso("material…")
    destino = proyecto / "fuentes" / "material"
    destino.mkdir(parents=True, exist_ok=True)
    registro: dict = {}
    try:
        archivos = [traer_items(proyecto, e.get("material") or [], k, destino, registro) for k, e in enumerate(escenas)]
    except Falla as f:
        sys.exit(f"✗ {f}")
    de_siempre.anotar_propios(escenas, registro)
    fuentes_md(proyecto, registro)

    # 3. El sonido: la voz, lo que pasa en la imagen, el ambiente de cada lugar y la música de esta historia (o la del usuario)
    reloj.paso("sonido…")
    hechos = proyecto / "work" / "sonidos"
    shutil.rmtree(hechos, ignore_errors=True)
    suya = next((p for p in narracion.MUSICA if (proyecto / p).exists()), None)
    cues, musica = sonidos.de(plan, hechos, con_musica=datos.get("musica", True) and not suya)
    if musica:  # detrás de las del usuario, que ganan
        narracion.MUSICA = (*narracion.MUSICA, musica.relative_to(proyecto).as_posix())
    pistas = narracion.sonar(proyecto, voz, cues, plan.dur)

    # 4. La edición
    reloj.paso("edición…")
    plantilla.al_dia(proyecto, SKILL, "Reddit.tsx")
    letras = publico / "assets" / "reddit" / "fonts"
    letras.mkdir(parents=True, exist_ok=True)
    for src in (SKILL / "assets" / "fonts").iterdir():
        shutil.copy2(src, letras / src.name)
    for archivo in relato.fuentes_de(datos["tono"]).values():
        if not (letras / archivo).exists():
            shutil.copy2(LETRAS / archivo, letras / archivo)
    estilo, medir = relato.estilo_de_voz(datos["tono"], ancho, alto)
    relato.armar(plan, archivos, proyecto, duracion=duracion, subs=grupos_de_lineas(dichas, estilo, medir, alto), sonido=pistas)
    # Las fotos y los clips que el usuario puso desde el Editor: si falta uno se para aquí, y FUENTES.md los nombra.
    cambiados.al_dia(proyecto)
    describir(proyecto, datos, [(e["t0"], e["titulo"]) for e in escenas if e["trato"] == "capitulo"], plan.dur)

    # 5. El render, por partes de un minuto, y el sonido pegado después
    reloj.paso("render…")
    nombre = nombre or re.sub(r"^reddit-", "", proyecto.name)
    mudo, tmp, final = out_dir / f"_reddit-{nombre}-video.mp4", out_dir / f"_reddit-{nombre}.mp4", out_dir / f"reddit-{nombre}.mp4"
    candado.tomar(proyecto)
    try:
        comprobar_disco(proyecto)
        dibujar(proyecto, mudo, "Reddit", cuadros=SKILL / "scripts" / "cuadros_render.cjs")
        ffmpeg("-i", str(mudo), "-i", str(publico / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac",
               "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(tmp))
        os.replace(tmp, final)
        mudo.unlink()
    finally:
        candado.soltar(proyecto)

    # 6. Portada, comprobación y la hoja para mirarlo de un vistazo
    reloj.paso("portada y revisión…")
    portada = poner_portada(de_siempre, proyecto, final, datos, plan, formato)
    r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(final), "--tamano", f"{ancho}x{alto}", "--negro-ok"], capture_output=True, text=True, encoding="utf-8")
    if r.returncode or "✘" in r.stdout:
        sys.exit(f"✗ comprobar.mjs encontró problemas en {final}:\n{(r.stdout or r.stderr)[-1500:]}")
    hoja_png = hoja(final, revision / "hoja.png", cada=max(1.5, total / 120))

    # 7. El proyecto entregado queda limpio
    shutil.rmtree(hechos, ignore_errors=True)
    if destino.is_dir() and not any(destino.iterdir()):
        destino.rmdir()
    if version == "corta":
        monetizar.comprobar(proyecto, datos, vertical, video=final)
    print(f"  Lo que va en la descripción, en {proyecto / 'descripcion.txt'}", flush=True)
    reloj.listo(final, [hoja_png, portada])
