"""
La Historia narrada, del proyecto a `out/reddit-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal] [--nombre <n>]

Lo que el agente deja en el proyecto:
- `fuentes/historia.md`: de dónde sale la historia y sus hechos (y `fuentes/tema/post.md`, el texto de un hilo real).
- `guion.md`: lo que se narra, escrito de nuevo y con punto de vista.
- `escenas.json`: qué se ve en cada parte (SKILL.md y `components/escenas.py`): `formato`, `origen`, `tono`,
  `portada_titulo` y `escenas`, cada una con la `palabra` del guion donde entra, su `trato` y lo suyo.
- `post.json`: solo si la historia es de un hilo real (`origen: "hilo"`): los datos de su tarjeta, con su `enlace`.
- `fuentes/voz/*.wav` (o `public/voz.wav` / `voz.wav`) y `public/musica.mp3`, opcional.

`--revisa` lo valida todo en un segundo, sin red ni voz, y dice de una vez lo que falta.

Las historias llevan su `mundo` (los personajes y cómo son) y las hace `hacer_relato.py`, con `components/relato.py`. Las
hechas antes de eso, sin `mundo`, siguen por aquí, con `components/escenas.py`, y salen igual que siempre.

Un video aún más viejo (`post.json` y `material.json` con un solo `fondo`, ya montado) se vuelve a hacer igual que siempre:
`main_de_antes`, con `components/director.py`.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "components"))
sys.path.insert(0, str(SKILL / "scripts"))

import hermit  # noqa: E402,F401 — dice qué paquete falta
import cambiados  # noqa: E402
import plantilla  # noqa: E402
from bancos import Falla, bajar_a, fuentes_md, resolver, traer_items  # noqa: E402
from disco import guardar_json  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from momentos import Reloj, errores_mojibake, hoja, palabras_de, parar, roto, segmentos_de, texto_guion, tiempos_de_escenas  # noqa: E402
from subtitulos import ESTILOS as ESTILOS_SUB, grupos_de_lineas, palabras_tiempo  # noqa: E402
from pistas import a_public, duracion_wav, ganancia_musica  # noqa: E402
from comp import FPS  # noqa: E402
import dibujos  # noqa: E402
import director  # noqa: E402
import escenas as de_escenas  # noqa: E402
import monetizar  # noqa: E402
import portada as de_portada  # noqa: E402

_args = sys.argv[1:]
_en = _args[_args.index("--en") + 1] if "--en" in _args[:-1] else ""
formato_arg = _args[_args.index("--formato") + 1] if "--formato" in _args[:-1] else None
nombre_arg = _args[_args.index("--nombre") + 1] if "--nombre" in _args[:-1] else None
PROYECTO = Path(_en).resolve() if _en else Path.cwd()

if PROYECTO == SKILL.parent or SKILL.parent in PROYECTO.parents:
    sys.exit(f"{PROYECTO} es la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
REFERENCIAS = ("mixkit:", "archive:", "commons:", "nasa:", "yt:")
REF_VIDEO = re.compile(r"^https?://\S+\.(mp4|webm|mov|m4v)(\?|$)", re.I)
SFX = SKILL / "sfx"
SFX_BASE = SKILL.parent / "video-base" / "assets" / "sfx"
LETRAS = SKILL.parent / "video-base" / "assets" / "fonts"
T_TARJETA = 3.0  # segundos que dura la tarjeta de Reddit; los cues de sonido y la tarjeta lo comparten


def primer(*partes: str) -> Path | None:
    return next((PROYECTO / p for p in partes if (PROYECTO / p).exists()), None)


def leer_post() -> tuple[dict, list[str]]:
    errores = []
    post_file = primer("post.json", "fuentes/tema/post.json")
    if post_file:
        try:
            datos = json.loads(post_file.read_text(encoding="utf-8-sig"))
        except Exception as e:
            return {}, [f"post.json no es un JSON válido ({e})"]
    else:
        post_md = primer("fuentes/tema/post.md", "post.md")
        if post_md:
            txt = post_md.read_text(encoding="utf-8", errors="replace")
            lineas = [ln.strip() for ln in txt.splitlines() if ln.strip()]
            titulo = lineas[0].lstrip("# ").strip() if lineas else "Historia de Reddit"
            datos = {
                "subreddit": "r/AskReddit",
                "autor": "u/RedditUser",
                "tiempo": "hace 4 h",
                "titulo": titulo,
                "votos": "14.2k",
                "comentarios": "1.8k"
            }
        else:
            errores.append("falta post.json (o fuentes/tema/post.md)")
            return {}, errores

    if not datos.get("titulo"):
        errores.append("post.json debe incluir al menos `titulo`")
    return datos, errores


def leer_material() -> tuple[dict, list[str]]:
    archivo = PROYECTO / "material.json"
    if not archivo.exists():
        if primer("public/fondo.mp4", "fondo.mp4"):
            return {"fondo": "public/fondo.mp4"}, []
        return {}, ["falta material.json con {\"fondo\": \"<referencia>\"} o public/fondo.mp4"]
    try:
        datos = json.loads(archivo.read_text(encoding="utf-8-sig"))
    except Exception as e:
        return {}, [f"material.json no es un JSON válido ({e})"]
    fondo = datos.get("fondo")
    if not fondo:
        return {}, ["material.json lleva clave `fondo`"]
    if not (str(fondo).startswith(REFERENCIAS) or REF_VIDEO.match(str(fondo)) or primer(str(fondo))):
        return {}, [f"«{fondo}» no es una referencia de video válida (mixkit:, archive:, commons:, nasa:, yt: o URL)"]
    return datos, []


def traer_fondo(material: dict, reloj: Reloj) -> Path:
    ref = str(material.get("fondo") or "")
    local = primer(ref, "public/fondo.mp4", "fondo.mp4")
    destino = PROYECTO / "public" / "fondo.mp4"
    if local and local.exists() and local != destino:
        destino.parent.mkdir(parents=True, exist_ok=True)
        try:
            os.link(local, destino)
        except OSError:
            shutil.copy2(local, destino)
        return destino
    if destino.exists() and not ref.startswith(REFERENCIAS):
        return destino

    reloj.paso(f"fondo: {ref}")
    try:
        origen = resolver("clip", ref)
    except Falla as e:
        sys.exit(f"✗ fondo: {e}")

    sello = PROYECTO / "work" / "fondo.json"
    try:
        previo = json.loads(sello.read_text(encoding="utf-8"))
    except Exception:
        previo = {}

    if previo.get("url") == origen["url"] and destino.exists():
        print("  el fondo ya está bajado: no se repite")
    else:
        destino.parent.mkdir(parents=True, exist_ok=True)
        try:
            bajar_a(origen["url"], destino)
        except Falla as e:
            sys.exit(f"✗ fondo: {e}")
        sello.parent.mkdir(parents=True, exist_ok=True)
        guardar_json(sello, {"ref": ref, "url": origen["url"]}, indent=None, salto=False)

    fuentes = ["# Fuentes", "", "| Archivo | Fuente | Licencia | Revisar derechos |", "|---|---|---|---|"]
    fuentes.append(f"| `public/fondo.mp4` | {origen.get('pagina', ref)} | {origen.get('licencia', '')} | {origen.get('revisar') or '—'} |")
    (PROYECTO / "FUENTES.md").write_text("\n".join(fuentes) + "\n", encoding="utf-8")
    return destino


def cues(duracion_total: float, t_tarjeta: float = T_TARJETA) -> list[tuple[float, str, float]]:
    """Los efectos del formato, en (segundo, nombre en sfx/, volumen): pop al aparecer la tarjeta,
    upvote a mitad de su lectura, whoosh al salir y outro hacia el final. Los usan la mezcla ffmpeg
    de `audio()` y las pistas del monitor de `pistas()` — los mismos tiempos en los dos."""
    cues: list[tuple[float, str, float]] = []
    # Cues amarrados a la tarjeta: pop al aparecer, upvote a mitad de la lectura, whoosh al salir.
    cues.append((0.05, "pop", 0.35))
    cues.append((t_tarjeta * 0.45, "upvote", 0.40))
    cues.append((t_tarjeta - 0.4, "whoosh", 0.30))
    # Outro final si dura más de 5s
    if duracion_total > 5.0:
        cues.append((max(0.0, duracion_total - 0.6), "outro", 0.35))
    return cues


def efecto(nombre: str) -> Path:
    """El archivo de un efecto: el del estilo o, si no lo tiene, el de video-base."""
    return next((p for p in (SFX / f"{nombre}.wav", SFX_BASE / f"{nombre}.wav") if p.exists()), SFX / f"{nombre}.wav")


def pistas(voz: Path, duracion_total: float, t_tarjeta: float = T_TARJETA, suyos: list | None = None) -> dict | None:
    """El bloque `sonido` de edicion.json: las pistas del monitor en vivo y de la línea de tiempo —
    la voz, la música en loop a su volumen con el mismo ducking de la mezcla y cada efecto en su
    golpe, cada fuente en `public/sonido/` por `pistas.py` de video-base. El video final no las usa:
    su audio es la mezcla ffmpeg de `audio()`, que es la que se masteriza."""
    total_f = round(duracion_total * FPS)
    dur = duracion_total
    out: dict = {}
    rel = a_public(voz, "voz", PROYECTO)
    n = round(duracion_wav(PROYECTO / "public" / rel) * FPS)
    out["voz"] = {"src": rel, "desde": 0, "hasta": min(total_f, n), "volumen": 1.0}
    voz_abs = PROYECTO / "public" / rel
    musica = primer("public/musica.mp3", "musica.mp3", "public/musica.wav")
    if musica:
        rel_m = a_public(musica, "musica", PROYECTO)
        out["musica"] = {"src": rel_m, "desde": 0, "hasta": total_f, "volumen": 0.10,
                         "ganancia": ganancia_musica(voz_abs, 0.0, dur,
                                                     fundido_in=1.0, fundido_out=1.5)}
    sfx = []
    for t, s, g in cues(duracion_total, t_tarjeta) if suyos is None else suyos:
        src = efecto(s)
        if not src.exists():
            continue
        rel_s = a_public(src, s, PROYECTO)
        n_s = round(duracion_wav(PROYECTO / "public" / rel_s) * FPS)
        desde = max(0, round(t * FPS))
        sfx.append({"src": rel_s, "desde": desde, "hasta": min(total_f, desde + max(1, n_s)), "volumen": g})
    if sfx:
        out["sfx"] = sfx
    return out


def audio(voz: Path, duracion_total: float, revision: Path, t_tarjeta: float = T_TARJETA, suyos: list | None = None,
          pico: tuple[str, ...] = ()) -> Path:
    audio_master = revision / "audio_master.wav"
    cues_lista = cues(duracion_total, t_tarjeta) if suyos is None else suyos

    musica = primer("public/musica.mp3", "musica.mp3", "public/musica.wav")
    if not cues_lista and not musica:
        subprocess.run(["node", str(BASE / "masterizar.mjs"), str(voz), str(audio_master), *pico], check=True)
        return audio_master

    sonidos: list[str] = []

    def indice(sonido: str) -> int:
        p = efecto(sonido)
        ruta = str(p) if p.exists() else str(sonido)
        if ruta not in sonidos:
            sonidos.append(ruta)
        return sonidos.index(ruta) + 1

    por_sonido: dict[int, list[tuple[float, float]]] = {}
    for t, son, gan in cues_lista:
        por_sonido.setdefault(indice(son), []).append((t, gan))

    entradas = ["-i", str(voz)]
    for ruta in sonidos:
        entradas.extend(["-i", ruta])

    mus_idx = None
    if musica:
        mus_idx = len(sonidos) + 1
        entradas.extend(["-stream_loop", "-1", "-i", str(musica)])

    # La voz alimenta la mezcla y, en paralelo, la clave del compresor lateral de la música.
    partes = []
    voz_mix = "vozm" if musica else "voz"
    if musica:
        partes.append("[0:a]aformat=channel_layouts=stereo,aresample=48000,asplit=2[vozm][vozk]")
    else:
        partes.append("[0:a]aformat=channel_layouts=stereo,aresample=48000[voz]")
    delays = []
    for i, suyos in por_sonido.items():
        n = len(suyos)
        partes.append(f"[{i}:a]asplit={n}" + "".join(f"[s{i}_{k}]" for k in range(n)))
        for k, (t, ganancia) in enumerate(suyos):
            ms = int(round(t * 1000))
            partes.append(f"[s{i}_{k}]adelay={ms}|{ms},volume={ganancia}[h{i}_{k}]")
            delays.append(f"[h{i}_{k}]")

    if mus_idx is not None:
        # Música en bucle, baja y con ducking real: el compresor lateral la hunde bajo la voz
        # y la devuelve en las pausas; fundidos de entrada y salida para que no corte en seco.
        salida = max(0.0, duracion_total - 1.5)
        partes.append(
            f"[{mus_idx}:a]aformat=channel_layouts=stereo,aresample=48000,volume=0.10,"
            f"afade=t=in:st=0:d=1.0,afade=t=out:st={salida:.3f}:d=1.5[mus]"
        )
        partes.append(
            "[mus][vozk]sidechaincompress=threshold=0.005:ratio=12:attack=0.01:release=0.8:makeup=1[musduck]"
        )
        delays.append("[musduck]")

    filtro = ";".join(partes) + f";[{voz_mix}]" + "".join(delays) + f"amix=inputs={len(delays) + 1}:duration=first:normalize=0[a]"
    mezcla = revision / "mezcla.wav"
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", *entradas, "-filter_complex", filtro, "-map", "[a]", str(mezcla)], check=True)
    subprocess.run(["node", str(BASE / "masterizar.mjs"), str(mezcla), str(audio_master), *pico], check=True)
    return audio_master


def main_de_antes() -> None:
    """El video de un solo fondo, tal como se hacía: solo para volver a montar uno que ya existe."""
    revisa = "--revisa" in _args
    formato = formato_arg or "vertical"
    if formato not in FORMATOS:
        sys.exit('formato debe ser "vertical" u "horizontal".')

    errores = []
    post, err_post = leer_post()
    errores.extend(err_post)
    material, err_mat = leer_material()
    errores.extend(err_mat)

    if not primer("guion.md"):
        errores.append("falta guion.md")
    else:
        if malo := roto((PROYECTO / "guion.md").read_text(encoding="utf-8", errors="replace")):
            errores.append(f"guion.md tiene codificación rota («{malo}»)")

    # Búsqueda de voz
    carpeta_voz = PROYECTO / "fuentes" / "voz"
    voz = None
    if carpeta_voz.is_dir():
        candidatos = [p for p in carpeta_voz.glob("*.wav") if p.is_file()]
        if candidatos:
            voz = max(candidatos, key=lambda p: p.stat().st_mtime)
    if not voz:
        voz = primer("public/voz.wav", "voz.wav")
    if not voz:
        errores.append("falta la voz en fuentes/voz/*.wav o public/voz.wav")

    if errores:
        for e in errores:
            print(f"✗ {e}")
        sys.exit(1)

    if revisa:
        print("✓ revisión: el proyecto de Reddit está completo y listo")
        return

    ancho, alto = FORMATOS[formato]
    reloj = Reloj(PROYECTO)
    revision = PROYECTO / "revision"
    revision.mkdir(exist_ok=True)
    out_dir = PROYECTO / "out"
    out_dir.mkdir(exist_ok=True)

    # 1. Fondo
    fondo_archivo = traer_fondo(material, reloj)
    fondo_dur = duracion(fondo_archivo)

    # 2. Voz
    reloj.paso("voz…")
    total = duracion(voz)
    reloj.nota("voz", f"{total:.1f} s")

    # 3. Transcripción
    reloj.paso("transcripción…")
    segmentos = segmentos_de(voz, revision / "transcripcion.json", transcribir)

    # 4. Audio profesional con cues y masterización
    reloj.paso("audio…")
    audio_master = audio(voz, total, revision, t_tarjeta=T_TARJETA)
    sonido = PROYECTO / "public" / "sonido.wav"
    if sonido.exists():
        sonido.unlink()
    try:
        os.link(audio_master, sonido)
    except OSError:
        shutil.copy2(audio_master, sonido)

    # La piel del estilo: el proyecto lleva su copia de assets/ en public/assets/reddit/ (la puso nuevo.py);
    # se refresca desde la skill por si mejoró después — si no, la edición sale con piezas viejas, sin las
    # nuevas o con fuentes que ya no están (@font-face caería al fallback).
    for nombre in ("tokens.css",):
        src, dst = SKILL / "assets" / nombre, PROYECTO / "public" / "assets" / "reddit" / nombre
        if src.exists() and (not dst.exists() or dst.read_bytes() != src.read_bytes()):
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    fuentes_src = SKILL / "assets" / "fonts"
    fuentes_dst = PROYECTO / "public" / "assets" / "reddit" / "fonts"
    if fuentes_src.is_dir():
        fuentes_dst.mkdir(parents=True, exist_ok=True)
        for f in fuentes_src.iterdir():
            if f.is_file() and (not (fuentes_dst / f.name).exists()
                                or (fuentes_dst / f.name).read_bytes() != f.read_bytes()):
                shutil.copy2(f, fuentes_dst / f.name)

    # 5. Edición y subtítulos
    reloj.paso("edición…")
    # Las líneas se agrupan midiendo con el tamaño MÁS GRANDE que el karaoke llega a renderizar
    # (el centro va al 108% del normal): si se midiera al tamaño chico, las líneas del centro se
    # saldrían del cuadro y cortarían palabras en los bordes.
    estilo_sub = dict(ESTILOS_SUB["varela"])
    letra_centro = min(ancho, alto) * 0.072 * 1.08
    if alto > ancho:
        estilo_sub["tam_v"] = letra_centro / ancho
    else:
        estilo_sub["tam_h"] = letra_centro / ancho
    # Las palabras van en mayúsculas ANTES de agrupar: el karaoke las pinta en mayúsculas y la
    # mayúscula es ~25 % más ancha — medir el texto original haría desbordar las líneas.
    subs = grupos_de_lineas(
        [(ini, fin, texto.upper()) for ini, fin, texto in palabras_tiempo(segmentos, 0.0)],
        estilo_sub, ancho, alto,
    )
    director.armar(
        post=post,
        fondo_src="fondo.mp4",
        fondo_dur=fondo_dur,
        proyecto=PROYECTO,
        ancho=ancho,
        alto=alto,
        total=total,
        audio="sonido.wav",
        subs=subs,
        t_tarjeta=T_TARJETA,
        sonido=pistas(voz, total, t_tarjeta=T_TARJETA),
    )

    # 6. Render Remotion
    reloj.paso("render…")
    nombre = nombre_arg or re.sub(r"^reddit-", "", PROYECTO.name)
    sin_sonido = out_dir / f"_reddit-{nombre}-video.mp4"
    final = out_dir / f"reddit-{nombre}.mp4"

    subprocess.run([
        "node", str(BASE / "render.cjs"), str(sin_sonido), "--id=Reddit", "--muted",
        "--concurrency=66%", "--crf=18", "--x264-preset=veryfast",
        "--pixel-format=yuv420p", "--color-space=bt709",
        f"--antes={SKILL / 'scripts' / 'cuadros_render.cjs'}",
        '--props={"cuadros":true}',
    ], cwd=PROYECTO, check=True)

    subprocess.run([
        "ffmpeg", "-nostdin", "-y", "-v", "error",
        "-i", str(sin_sonido), "-i", str(sonido),
        "-map", "0:v", "-map", "1:a",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
        "-movflags", "+faststart", str(final),
    ], check=True)
    sin_sonido.unlink(missing_ok=True)

    # 7. Portada de primer fotograma en vertical (PORTADA.md de video-base). Si el agente no dejó
    # portada.png, se genera la de respaldo: un cuadro del video con el título del post encima, en
    # Varela Round y el naranja de Reddit — nunca sale sin portada.
    if alto > ancho:
        portada_img = primer("portada.png", "public/portada.png", "portada/portada.png")
        if not portada_img:
            portada_img = PROYECTO / "portada.png"
            subprocess.run(["node", str(BASE / "portada_sin_ia.mjs"), str(final), str(portada_img),
                            "--titulo", str(post.get("titulo") or nombre),
                            "--fuente", str(SKILL / "assets" / "fonts" / "VarelaRound-Regular.ttf"),
                            "--color", "#ff4500"], cwd=PROYECTO, check=False)
        if portada_img.exists():
            subprocess.run(["node", str(BASE / "portada.mjs"), str(final), str(portada_img)], check=False)

    # 8. Hoja de cuadros de revisión
    reloj.paso("hoja…")
    hoja_png = hoja(final, revision / "hoja.png")

    # 9. Limpieza estricta de proyecto entregado
    carpeta_voz.mkdir(parents=True, exist_ok=True)
    if carpeta_voz in voz.parents:
        for viejo in (PROYECTO / "public" / "voz.wav", PROYECTO / "voz.wav"):
            viejo.unlink(missing_ok=True)
    else:
        destino_voz = carpeta_voz / "voz.wav"
        if not destino_voz.exists() or destino_voz.stat().st_mtime < voz.stat().st_mtime:
            shutil.move(str(voz), str(destino_voz))
        else:
            voz.unlink(missing_ok=True)

    for patron in ("mezcla.wav", "audio_master.wav"):
        for f in revision.glob(patron):
            f.unlink(missing_ok=True)
    for f in PROYECTO.rglob("*.huella"):
        if "node_modules" not in f.parts:
            f.unlink(missing_ok=True)
    if (PROYECTO / "portada.png").exists():
        (PROYECTO / "portada.jpg").unlink(missing_ok=True)

    reloj.listo(final, [hoja_png])



# ------------------------------------------------------------------ las historias por escenas

CAMPOS_POST = ("subreddit", "autor", "tiempo", "titulo", "votos", "comentarios", "enlace")
EJEMPLO = """    {"formato": "vertical", "origen": "ficcion", "tono": "hogar", "portada_titulo": "Cancelé su boda", "escenas": [
      {"palabra": "Cancelé la boda", "trato": "objeto", "dibujo": "anillo"},
      {"palabra": "Todo empezó", "trato": "lugar", "material": [{"clip": "mixkit:4421"}], "rotulo": "La cocina de mi madre"},
      {"palabra": "Entonces miré", "trato": "giro", "frase": "La firma era la mía"}]}"""
SEGUIDAS = 12  # palabras iguales y seguidas con el hilo: de ahí en más es su texto, no el nuestro


def es_de_antes() -> bool:
    """¿Es un video de un solo fondo ya montado? Lo dice su edición: un clip de fondo por debajo de todo."""
    if (PROYECTO / "escenas.json").exists() or not (PROYECTO / "src" / "edicion.json").exists():
        return False
    try:
        videos = json.loads((PROYECTO / "src" / "edicion.json").read_text(encoding="utf-8")).get("videos") or []
    except (ValueError, AttributeError):
        return False
    return any(v.get("pieza") == "fondo" or str(v.get("src") or "").startswith("fondo.") for v in videos)


def con_mundo() -> bool:
    """Las historias de ahora llevan `mundo` en escenas.json, o vienen de un `nuevo.py` que ya lo pide (su plantilla lo dice)."""
    try:
        if "mundo" in json.loads((PROYECTO / "escenas.json").read_text(encoding="utf-8-sig")):
            return True
    except (OSError, ValueError, TypeError):
        pass
    try:
        return json.loads((PROYECTO / "src" / "edicion.json").read_text(encoding="utf-8")).get("mundo") is True
    except (OSError, ValueError, AttributeError):
        return False


def copiadas(guion: list[str], hilo: list[str], n: int = SEGUIDAS) -> str:
    """Las primeras `n` palabras seguidas del guion que son las del hilo, o vacío."""
    suyas = {tuple(hilo[i:i + n]) for i in range(len(hilo) - n + 1)}
    return next((" ".join(guion[i:i + n]) for i in range(len(guion) - n + 1) if tuple(guion[i:i + n]) in suyas), "")


def leer(nombre: str, errores: list[str], falta: str) -> str:
    """Un texto del proyecto; si no está, está vacío o vino con la codificación rota, lo suma a `errores`."""
    archivo = PROYECTO / nombre
    texto = archivo.read_text(encoding="utf-8-sig", errors="replace") if archivo.exists() else ""
    if not texto.strip():
        errores.append(f"falta {nombre}: {falta}")
    elif malo := roto(texto):
        errores.append(f"{nombre} tiene la codificación rota («{malo}»): reescríbelo en UTF-8")
    return texto


def leer_post_real(origen: str, errores: list[str]) -> dict | None:
    """Los datos de la tarjeta: solo los de un hilo real, completos. Nada se rellena: un dato inventado sería mentira."""
    archivo = primer("post.json", "fuentes/tema/post.json")
    if origen != "hilo":
        if archivo:
            errores.append("post.json solo va si la historia es de un hilo real que te pasó el usuario (`origen`: \"hilo\"). "
                           "Una publicación inventada no se enseña como real: bórralo y abre con la escena más fuerte")
        return None
    if not archivo:
        errores.append("falta post.json con los datos del hilo que te pasó el usuario: " + ", ".join(CAMPOS_POST))
        return None
    try:
        datos = json.loads(archivo.read_text(encoding="utf-8-sig"))
        assert isinstance(datos, dict)
    except (ValueError, AssertionError):
        errores.append("post.json no es un objeto JSON válido")
        return None
    errores += errores_mojibake(datos, "post.json")
    if faltan := [c for c in CAMPOS_POST if not str(datos.get(c) or "").strip()]:
        errores.append(f"post.json: falta {', '.join(faltan)}, tal como está en el hilo real (nada se inventa)")
    elif not re.match(r"https?://\S+", str(datos["enlace"])):
        errores.append("post.json: `enlace` es la dirección del hilo real")
    return datos


def leer_escenas() -> tuple[dict, list[str]]:
    """Todo lo que se puede saber sin red ni voz: escenas.json, el guion, la fuente y el hilo. (datos, lo que falla)."""
    errores: list[str] = []
    leer("fuentes/historia.md", errores, "de dónde sale la historia y sus hechos (quién, qué, cuándo, cómo acaba)")
    leer("guion.md", errores, "lo que se narra")
    archivo = PROYECTO / "escenas.json"
    if not archivo.exists():
        solo = " Un solo fondo para todo el video ya no se hace:" if primer("material.json", "public/fondo.mp4", "fondo.mp4") else ""
        return {}, [*errores, f"falta escenas.json.{solo} cada parte de la historia lleva su propia escena, con su `palabra`, su "
                              f"`trato` ({', '.join(de_escenas.TRATOS)}) y lo suyo. Escríbelo en la raíz del proyecto, así:\n{EJEMPLO}"]
    try:
        datos = json.loads(archivo.read_text(encoding="utf-8-sig"))
    except ValueError as e:
        return {}, [*errores, f"escenas.json no es JSON: {e}"]
    if not isinstance(datos, dict):
        return {}, [*errores, "escenas.json no es un objeto: lleva `formato`, `origen`, `tono`, `portada_titulo` y `escenas`"]
    errores += errores_mojibake(datos, "escenas.json")
    formato = formato_arg or datos.get("formato", "vertical")
    if formato not in FORMATOS:
        return datos, [*errores, f'`formato` «{formato}»: va "vertical" u "horizontal"']
    datos["post"] = leer_post_real(str(datos.get("origen")), errores)
    if not isinstance(datos.get("monetizar", False), bool):
        errores.append("`monetizar` es true (el video dura de 65 a 90 s) o se quita")
    forma = de_escenas.revisar(datos, PROYECTO, *FORMATOS[formato], con_post=bool(datos["post"]))
    errores += forma
    if not (PROYECTO / "guion.md").exists():
        return datos, errores
    dichas = palabras_de(texto_guion(PROYECTO))
    if datos.get("origen") == "hilo":
        hilo = leer("fuentes/tema/post.md", errores, "el texto del hilo real, para contarlo con tus palabras y no leerlo tal cual")
        if igual := copiadas(dichas, palabras_de(hilo)):
            errores.append(f"guion.md lee el hilo tal cual («{igual}…»): cuéntalo con tus palabras y con tu punto de vista")
    escenas = datos.get("escenas")
    if isinstance(escenas, list) and escenas and all(isinstance(e, dict) for e in escenas):
        # Los mensajes con su propia `palabra` también se buscan; con la forma rota, ya se dijo arriba.
        sanas = [{**e, "mensajes": [g for g in e.get("mensajes") or [] if isinstance(g, dict)] if isinstance(e.get("mensajes"), list) else []}
                 for e in escenas]
        malas = de_escenas.anclar_escenas(sanas, dichas, "el guion")
        errores += malas
        if not malas and not forma:
            errores += de_escenas.revisar_ritmo(*de_escenas.estimar(escenas, dichas))
    return datos, errores


def buscar_voz() -> Path | None:
    """La voz: la última de `fuentes/voz/` (VOZ.md) o, si no, las rutas viejas."""
    carpeta = PROYECTO / "fuentes" / "voz"
    suyas = [p for p in carpeta.glob("*.wav") if p.is_file()] if carpeta.is_dir() else []
    return max(suyas, key=lambda p: p.stat().st_mtime) if suyas else primer("public/voz.wav", "voz.wav")


def mismo_tono(tono: str) -> list[str]:
    """Los videos vecinos hechos hace menos de una semana con este tono: dos historias distintas no se ven iguales."""
    iguales = []
    for otro in PROYECTO.parent.glob("*/escenas.json"):
        try:
            if otro.parent != PROYECTO and time.time() - otro.stat().st_mtime < 7 * 86400 \
                    and json.loads(otro.read_text(encoding="utf-8-sig")).get("tono") == tono:
                iguales.append(otro.parent.name)
        except (OSError, ValueError, AttributeError):
            continue
    return sorted(iguales)


def anotar_propios(escenas: list[dict], registro: dict) -> None:
    """En FUENTES.md, también lo que no vino de un banco: lo del usuario y las ilustraciones generadas."""
    que = {"usuario": "Del usuario", "ia": "Ilustración generada con IA"}
    for k, e in enumerate(escenas):
        for j, item in enumerate(e.get("material") or []):
            if item.get("origen") in que:
                tipo = "foto" if "foto" in item else "clip"
                registro[f"e{k + 1}-{j + 1}"] = {"tipo": tipo, "ref": item[tipo], "licencia": que[item["origen"]]}


def enlazar(origen: Path, destino: Path) -> None:
    destino.unlink(missing_ok=True)
    try:
        os.link(origen, destino)
    except OSError:
        shutil.copy2(origen, destino)


def portada(final: Path, datos: dict, escenas: list[dict], archivos: list[list[Path]], formato: str) -> None:
    """
    La portada (PORTADA.md): la que dejó el agente o la del estilo, dibujada con la imagen que abre la historia (o la de
    su giro) y el título en los bloques de su tono (components/portada.py). En vertical va de primer fotograma; en
    horizontal es la miniatura, aparte.
    """
    img = primer("portada.png", "public/portada.png", "portada/portada.png", "portada/portada.jpg")
    if not img:
        img, tono, temporal = PROYECTO / "portada.png", datos["tono"], PROYECTO / "revision" / "_portada"
        k = de_portada.elegir(escenas)
        temporal.mkdir(parents=True, exist_ok=True)
        try:
            foto = Path(archivos[k][0]).resolve() if archivos[k] else None
            if foto and de_escenas.es_clip(escenas[k]["material"][0]):
                cuadro = temporal / "cuadro.jpg"
                desde = de_escenas.desde_de(escenas[k]["material"][0])
                ffmpeg("-ss", f"{desde + min(1.0, max(0.0, (duracion(foto) - desde) / 2)):.2f}", "-i", str(foto), "-frames:v", "1", "-q:v", "2", str(cuadro))
                foto = cuadro
            (temporal / "portada.html").write_text(de_portada.pagina(datos, k, foto, formato, LETRAS), encoding="utf-8")
            subprocess.run(["node", str(SKILL / "scripts" / "pagina.mjs"), str(temporal / "portada.html"), str(img),
                            *map(str, de_portada.MEDIDAS[formato])], check=True)
        finally:
            shutil.rmtree(temporal, ignore_errors=True)
        # Para que el Editor parta de este título, con la letra del tono y sin contorno.
        guardar_json(img.with_suffix(".json"), {
            "version": 1, "propuesto": datos["portada_titulo"], "t": round((escenas[k]["t0"] + escenas[k]["t1"]) / 2, 2), "contorno": 0,
            "fuente": (LETRAS / de_escenas.VESTIDO[tono]["letra"][1]).as_posix(), "color": dibujos.TONOS[tono]["voz"],
            "resaltar": de_portada.renglones(datos["portada_titulo"], tono, formato)[0][-1]})
    if formato == "vertical" and img.exists():
        subprocess.run(["node", str(BASE / "portada.mjs"), str(final), str(img)], check=False)


def main() -> None:
    if es_de_antes():
        return main_de_antes()
    if con_mundo():
        from hacer_relato import hacer
        return hacer(sys.modules[__name__], PROYECTO, formato_arg, nombre_arg, "--revisa" in _args)
    datos, errores = leer_escenas()
    voz = buscar_voz()
    revisa = "--revisa" in _args
    if not voz and not revisa:
        errores.append("falta la voz en fuentes/voz/*.wav (VOZ.md de video-base)")
    parar(errores, "Historia narrada")
    para_monetizar = datos.get("monetizar") is True
    if para_monetizar:
        monetizar.antes(len(palabras_de(texto_guion(PROYECTO))), voz, portada=(formato_arg or datos.get("formato", "vertical")) == "vertical")
    if revisa:
        print("✓ revisión: la historia está completa" + ("" if voz else "; falta la voz en fuentes/voz/")
              + ("; ya puedes lanzar hacer.py de fondo" if voz else ""))
        if datos["origen"] == "ficcion":
            print("  Es ficción: dilo en la descripción que propongas, sin nombres reales ni pruebas que parezcan de un caso de verdad")
        if iguales := mismo_tono(datos["tono"]):
            print(f"  Ojo: {', '.join(iguales[:3])} ya usa el tono «{datos['tono']}»: si las historias no se parecen, dale otro a esta")
        return

    formato = formato_arg or datos.get("formato", "vertical")
    ancho, alto = FORMATOS[formato]
    reloj = Reloj(PROYECTO)
    revision, out_dir, publico = PROYECTO / "revision", PROYECTO / "out", PROYECTO / "public"
    for carpeta in (revision, out_dir, publico):
        carpeta.mkdir(exist_ok=True)

    # 1. La voz y lo que dijo: en qué segundo entra cada escena y cada mensaje
    reloj.paso("voz…")
    total = duracion(voz)
    reloj.nota("voz", f"{total:.1f} s")
    reloj.paso("transcripción…")
    segmentos = segmentos_de(voz, revision / "transcripcion.json", transcribir, reloj)
    reloj.paso("escenas…")
    lista = datos["escenas"]
    escenas = de_escenas.con_tiempos(lista, tiempos_de_escenas(de_escenas.anclas(lista), segmentos, total), total)
    parar(de_escenas.revisar_ritmo(escenas, total, estimado=False), "escenas.json, con los tiempos de la voz")

    # 2. El material de cada escena, una vez por referencia, con su licencia en FUENTES.md
    reloj.paso("material…")
    destino = PROYECTO / "fuentes" / "material"
    destino.mkdir(parents=True, exist_ok=True)
    registro: dict = {}
    try:
        archivos = [traer_items(PROYECTO, e.get("material") or [], k, destino, registro) for k, e in enumerate(escenas)]
    except Falla as f:
        sys.exit(f"✗ {f}")
    anotar_propios(escenas, registro)
    fuentes_md(PROYECTO, registro)

    # 3. El sonido: la voz, la música debajo y un efecto en cada cambio que lo pide, masterizado
    reloj.paso("audio…")
    efectos = de_escenas.cues(escenas, total, con_post=bool(datos.get("post")))
    enlazar(audio(voz, total, revision, suyos=efectos, pico=("--pico", "-1.4")), publico / "sonido.wav")

    # 4. La edición
    reloj.paso("edición…")
    plantilla.al_dia(PROYECTO, SKILL, "Reddit.tsx")
    piel = publico / "assets" / "reddit"
    (piel / "fonts").mkdir(parents=True, exist_ok=True)
    for src in (SKILL / "assets" / "fonts").iterdir():
        shutil.copy2(src, piel / "fonts" / src.name)
    for archivo in de_escenas.fuentes_de(datos["tono"]).values():
        shutil.copy2(LETRAS / archivo, piel / "fonts" / archivo)
    estilo, medir = de_escenas.estilo_de_voz(datos["tono"], ancho, alto)
    subs = grupos_de_lineas([(a, b, t.upper()) for a, b, t in palabras_tiempo(segmentos, 0.0)], estilo, medir, alto)
    de_escenas.armar(datos, escenas, archivos, PROYECTO, ancho, alto, total, duracion=duracion, post=datos.get("post"), subs=subs,
                     sonido=pistas(voz, total, suyos=efectos))
    # Las fotos y los clips que el usuario puso desde el Editor: si falta uno se para aquí, y FUENTES.md los nombra.
    cambiados.al_dia(PROYECTO)

    # 5. El render, sin sonido, y el sonido pegado después (como en los demás estilos del motor)
    reloj.paso("render…")
    nombre = nombre_arg or re.sub(r"^reddit-", "", PROYECTO.name)
    mudo, final = out_dir / f"_reddit-{nombre}-video.mp4", out_dir / f"reddit-{nombre}.mp4"
    subprocess.run(["node", str(BASE / "render.cjs"), str(mudo), "--id=Reddit", "--muted", "--concurrency=66%", "--crf=18",
                    "--x264-preset=veryfast", "--pixel-format=yuv420p", "--color-space=bt709",
                    f"--antes={SKILL / 'scripts' / 'cuadros_render.cjs'}", '--props={"cuadros":true}'], cwd=PROYECTO, check=True)
    ffmpeg("-i", str(mudo), "-i", str(publico / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac",
           "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(final))
    mudo.unlink()

    # 6. Portada, comprobación y la hoja para mirarlo de un vistazo
    reloj.paso("portada y revisión…")
    portada(final, datos, escenas, archivos, formato)
    r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(final), "--tamano", f"{ancho}x{alto}", "--negro-ok"],
                       capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        sys.exit(f"✗ comprobar.mjs encontró problemas en {final}:\n{(r.stdout or r.stderr)[-1500:]}")
    hoja_png = hoja(final, revision / "hoja.png")

    # 7. El proyecto entregado queda limpio: la voz en su carpeta y nada de lo intermedio
    carpeta_voz = PROYECTO / "fuentes" / "voz"
    carpeta_voz.mkdir(parents=True, exist_ok=True)
    if carpeta_voz not in voz.parents:
        shutil.move(str(voz), str(carpeta_voz / "voz.wav"))
    for f in (publico / "voz.wav", PROYECTO / "voz.wav", revision / "mezcla.wav", revision / "audio_master.wav"):
        f.unlink(missing_ok=True)
    if (PROYECTO / "portada.png").exists():
        (PROYECTO / "portada.jpg").unlink(missing_ok=True)
    if destino.is_dir() and not any(destino.iterdir()):
        destino.rmdir()
    if para_monetizar:
        monetizar.al_final(final)
    reloj.listo(final, [hoja_png])


if __name__ == "__main__":
    main()
