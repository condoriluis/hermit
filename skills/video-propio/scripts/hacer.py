"""
El video entero en un comando, de fondo: de `plan.json` (lo único que escribe el agente: qué foto o video del
usuario va en cada momento, en qué orden y con qué título) a `out/final.mp4`, medido y con su hoja para mirarlo.

    python -I -B -X utf8 <skill>/scripts/hacer.py --revisa     solo revisa plan.json y el material (un segundo)
    python -I -B -X utf8 <skill>/scripts/hacer.py --arma       todo menos el render: para mirar cuadros con cuadros.cjs
    python -I -B -X utf8 <skill>/scripts/hacer.py              todo: media, sonido, render, medida y hoja

Un plan con `tema` (viaje, familia, evento, producto o deporte) lo arma `components/director.py`, con su música y sus
composiciones, y lo dibuja `src/Tema.tsx`. Uno sin `tema`, el de los proyectos de antes, sigue como lo que sigue aquí.

Desde la raíz del proyecto (la carpeta que dejó `nuevo.py`). En orden, y para en el primer ✗ diciendo todo lo que
hay que arreglar de una vez:

1. Comprueba plan.json: cada archivo existe, cada video tiene `desde`/`hasta` dentro de su duración, cada collage
   trae de 2 a 4 fotos, los segundos son positivos.
2. Prepara el material en public/media/ (lo ya hecho no se rehace): las fotos a jpg/png de máximo 2560 px y los
   videos recortados y normalizados a H.264 yuv420p bt709 a 30 fps (así Remotion los decodifica siempre, sea cual
   sea el formato del celular).
3. El sonido dentro de la composición (pistas separadas para el motor en vivo y la línea de tiempo):
   la música en `public/sonido/` a su volumen con fundidos y el ducking bajo la voz (su envolvente se
   mide aquí y la aplica el `volume` de Remotion, cuadro a cuadro), la voz en su `voz_desde`, y el kit
   sfx/ del estilo en los cortes del montaje.
4. Con voz, los subtítulos dentro de la composición: las palabras de la voz medidas (el Whisper de Hermit, una vez
   por archivo) y partidas en líneas, hasta la tarjeta de cierre. Con `subtitulos: false` en el plan, sin ellos.
5. Escribe src/montaje.json con las escenas medidas en cuadros y corre terminar.py: render con sonido,
   masterizado a −14 LUFS, out/final.mp4 y su comprobación. Después la hoja de contacto en revision/hoja.png.
"""

import json
import math
import os
import re
import shutil
import subprocess
import sys
import textwrap
from html import escape
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
RAIZ = Path.cwd()
PY = [sys.executable, "-I", "-B", "-X", "utf8"]
# Los scripts de la skill buscan video-base por HERMIT_SKILLS: que sea la de esta copia, no la de la app instalada.
os.environ.setdefault("HERMIT_SKILLS", str(SKILL.parent))
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "scripts"))
sys.path.append(str(SKILL / "components"))
import cambiados  # noqa: E402
import declaracion  # noqa: E402
from disco import guardar_json  # noqa: E402
from formato import formato, tamano  # noqa: E402
from hermit import transcribir  # noqa: E402
from momentos import segmentos_de  # noqa: E402
from pistas import a_public, duracion_wav, firma, ganancia_musica  # noqa: E402
from subtitulos import ESTILOS as ESTILOS_SUB, grupos_de_lineas, linea, palabras_tiempo  # noqa: E402

MOVIMIENTOS = {"acercar", "alejar", "izquierda", "derecha", "arriba", "abajo"}
TIPOS_FOTO = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff", ".heic", ".heif", ".avif"}
MUSICA = (".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac")


def correr(cmd: list[str], que: str, fatal: bool = True) -> str:
    r = subprocess.run(cmd, cwd=RAIZ, capture_output=True, text=True, encoding="utf-8", errors="replace")
    salida = (r.stdout + r.stderr).strip()
    if r.returncode and fatal:
        sys.exit(f"✗ {que} falló:\n" + salida[-2500:])
    return salida


def resolver(ruta: str) -> Path:
    """La ruta del plan, relativa al proyecto o absoluta; fuentes/ se intenta si no está donde dice."""
    p = Path(ruta)
    if not p.is_absolute():
        p = RAIZ / p
    if not p.exists() and not Path(ruta).is_absolute():
        q = RAIZ / "fuentes" / Path(ruta).name
        if q.exists():
            p = q
    return p


def segundos_de(e: dict) -> float:
    if e.get("tipo") == "video":
        return float(e.get("hasta", 0)) - float(e.get("desde", 0))
    return float(e.get("segundos", 2.2))


def resumen(plan: dict) -> None:
    """plan.md: el plan en lectura para la etapa «Plan» del estudio. Se rehace en cada corrida, del plan.json
    validado (antes de que `preparar` le cambie las rutas): el JSON sigue siendo la fuente, esto solo lo cuenta."""
    lineas = ["# Plan del video", ""]
    escenas = plan.get("escenas", [])
    total = sum(segundos_de(e) for e in escenas)
    for clave in ("intro", "cierre"):
        if plan.get(clave):
            total += float(plan[clave].get("segundos", 2.2))
    lineas.append(f"**{len(escenas)} escenas** · ~{total:.0f} s · formato {formato(RAIZ)}")
    if plan.get("musica"):
        lineas.append(f"**Música:** `{plan['musica']}`")
    if plan.get("musica_volumen") is not None:
        lineas.append(f"**Volumen de la música:** {float(plan['musica_volumen']):.2f}")
    if plan.get("voz"):
        lineas.append(f"**Voz:** `{plan['voz']}`")
    if plan.get("voz_volumen") is not None:
        lineas.append(f"**Volumen de la voz:** {float(plan['voz_volumen']):.2f}")
    if plan.get("voz") and plan.get("subtitulos") is False:
        lineas.append("**Subtítulos:** sin ellos")
    lineas += ["", "## Escenas", ""]
    n = 0

    def tarjeta(nombre: str, t: dict) -> None:
        nonlocal n
        n += 1
        detalle = " — ".join(x for x in (t.get("titulo"), t.get("subtitulo")) if x)
        lineas.append(f"{n}. **{nombre}** · {float(t.get('segundos', 2.2)):.1f} s" + (f" — «{detalle}»" if detalle else ""))

    if plan.get("intro"):
        tarjeta("Intro", plan["intro"])
    movs = {"acercar": "acercar", "alejar": "alejar", "izquierda": "izquierda", "derecha": "derecha",
            "arriba": "arriba", "abajo": "abajo"}
    for e in escenas:
        n += 1
        seg = segundos_de(e)
        tipo = e.get("tipo")
        titulo = e.get("titulo") or e.get("subtitulo") or ""
        if tipo == "collage":
            que = f"collage de {len(e.get('fotos', []))} fotos"
        elif tipo == "foto":
            que = f"`{e.get('archivo', '?')}`"
            if e.get("mov"):
                que += f" · paneo {movs.get(e['mov'], e['mov'])}"
        elif tipo == "video":
            que = f"`{e.get('archivo', '?')}` ({float(e.get('desde', 0)):.1f}–{float(e.get('hasta', 0)):.1f} s)"
        else:
            que = str(tipo)
        extra = f" — «{titulo}»" if titulo else ""
        lineas.append(f"{n}. **{(tipo or '?').capitalize()}** · {seg:.1f} s — {que}{extra}")
    if plan.get("cierre"):
        tarjeta("Cierre", plan["cierre"])
    (RAIZ / "plan.md").write_text("\n".join(lineas) + "\n", encoding="utf-8")


def duracion_video(p: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def es_video(p: Path) -> bool:
    return p.suffix.lower() in {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".3gp", ".mts"}


def leer_plan() -> tuple[dict, list[str]]:
    f = RAIZ / "plan.json"
    if not f.exists():
        sys.exit("✗ Falta plan.json en la raíz del proyecto: es lo que hace el agente (qué va, en qué orden).")
    try:
        plan = json.loads(f.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        sys.exit(f"✗ plan.json no es JSON válido: {e}")
    errores: list[str] = []
    escenas = plan.get("escenas")
    if not isinstance(escenas, list) or not escenas:
        errores.append("plan.json: `escenas` debe ser una lista con al menos un momento")
        escenas = escenas if isinstance(escenas, list) else []
    durs: dict[str, float] = {}
    for i, e in enumerate(escenas):
        k = f"escena {i + 1}"
        if not isinstance(e, dict):
            errores.append(f"{k}: no es un objeto")
            continue
        tipo = e.get("tipo")
        if tipo == "collage":
            fotos = e.get("fotos")
            if not isinstance(fotos, list) or not 2 <= len(fotos) <= 4:
                errores.append(f"{k} (collage): `fotos` debe tener de 2 a 4 fotos")
            else:
                for j, fo in enumerate(fotos):
                    if not isinstance(fo, dict) or not fo.get("archivo"):
                        errores.append(f"{k} foto {j + 1}: falta `archivo`")
                    else:
                        p = resolver(str(fo["archivo"]))
                        if not p.exists():
                            errores.append(f"{k} foto {j + 1}: no existe {fo['archivo']}")
            seg = e.get("segundos")
            if not isinstance(seg, (int, float)) or not 1.5 <= seg <= 12:
                errores.append(f"{k} (collage): `segundos` debe estar entre 1,5 y 12")
        elif tipo in ("foto", "video"):
            arc = e.get("archivo")
            if not arc:
                errores.append(f"{k} ({tipo}): falta `archivo`")
            else:
                p = resolver(str(arc))
                if not p.exists():
                    errores.append(f"{k} ({tipo}): no existe {arc}")
                elif tipo == "video":
                    if p not in durs:
                        durs[p] = duracion_video(p)
                    if not durs[p]:
                        errores.append(f"{k} (video): ffprobe no pudo leer {arc}")
                    desde, hasta = e.get("desde"), e.get("hasta")
                    if not all(isinstance(x, (int, float)) for x in (desde, hasta)):
                        errores.append(f"{k} (video): faltan `desde` y `hasta` (segundos dentro del video)")
                    elif not (0 <= desde < hasta <= durs[p] + 0.05):
                        errores.append(f"{k} (video): `desde`/`hasta` fuera del video ({durs[p]:.1f} s): {desde}–{hasta}")
                    elif hasta - desde < 0.8:
                        errores.append(f"{k} (video): el tramo dura menos de 0,8 s ({desde}–{hasta})")
                else:
                    if p.suffix.lower() not in TIPOS_FOTO:
                        errores.append(f"{k} (foto): {arc} no parece imagen ({p.suffix})")
            if tipo == "foto":
                seg = e.get("segundos")
                if not isinstance(seg, (int, float)) or not 0.8 <= seg <= 15:
                    errores.append(f"{k} (foto): `segundos` debe estar entre 0,8 y 15")
            if e.get("mov") is not None and e["mov"] not in MOVIMIENTOS:
                errores.append(f"{k}: `mov` debe ser uno de {sorted(MOVIMIENTOS)}")
        else:
            errores.append(f"{k}: `tipo` debe ser foto, video o collage (llegó {tipo!r})")
    for clave in ("intro", "cierre"):
        t = plan.get(clave)
        if t is None:
            continue
        if not isinstance(t, dict) or not t.get("titulo"):
            errores.append(f"plan.json: `{clave}` debe ser un objeto con `titulo`")
        elif not isinstance(t.get("segundos", 2.2), (int, float)) or not 1 <= t.get("segundos", 2.2) <= 8:
            errores.append(f"plan.json: `{clave}.segundos` debe estar entre 1 y 8")
    for clave in ("musica", "voz"):
        r = plan.get(clave)
        if r and clave == "musica":
            # La canción puede ser una ruta del proyecto o un archivo de public/assets/music/.
            if not (resolver(str(r)).exists() or (RAIZ / "public" / "assets" / "music" / Path(str(r)).name).exists()):
                errores.append(f"plan.json: `musica` no existe: {r}")
        elif r and not resolver(str(r)).exists():
            errores.append(f"plan.json: `{clave}` no existe: {r}")
    m = plan.get("musica")
    if m is not None and m is not False and not isinstance(m, str):
        errores.append("plan.json: `musica` debe ser la ruta de una canción o `false` (sin música)")
    for clave in ("musica_volumen", "voz_volumen"):
        v = plan.get(clave)
        if v is not None and (isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= 1):
            errores.append(f"plan.json: `{clave}` debe ser un número entre 0 y 1")
    if plan.get("sfx") is not None and not isinstance(plan["sfx"], bool):
        errores.append("plan.json: `sfx` debe ser `false` para quitar los efectos o no ponerse")
    if plan.get("subtitulos") is not None and not isinstance(plan["subtitulos"], bool):
        errores.append("plan.json: `subtitulos` debe ser `false` para quitar los de la voz o no ponerse")
    return plan, errores


def preparar_foto(p: Path, salida: Path) -> None:
    """La foto a jpg (o png si traía transparencia posible), de máximo 2560 px: liviana para el render."""
    if p.suffix.lower() == ".png":
        vf = "scale='min(iw,2560)':'min(ih,2560)':force_original_aspect_ratio=decrease"
        correr(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(p), "-vf", vf, str(salida)], "la foto")
    else:
        vf = "scale='min(iw,2560)':'min(ih,2560)':force_original_aspect_ratio=decrease"
        correr(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(p), "-vf", vf, "-q:v", "3", str(salida)], "la foto")


def preparar_video(p: Path, desde: float, hasta: float, salida: Path) -> None:
    """El tramo del video, normalizado: H.264 yuv420p bt709, 30 fps, sin audio, rotación aplicada."""
    vf = ("fps=30,scale='min(iw,1920)':'min(ih,1920)':force_original_aspect_ratio=decrease,setsar=1")
    correr(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{desde:.3f}", "-t", f"{hasta - desde:.3f}", "-i", str(p),
            "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
            "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
            "-g", "30", "-an", "-movflags", "+faststart", str(salida)], "el video")


def preparar(plan: dict) -> dict:
    """Cada archivo del plan a public/media/ con nombre por contenido: lo ya hecho no se rehace. Devuelve el plan
    con las rutas ya cambiadas a `media/…` (las que entiende staticFile); la del usuario queda en `origen`."""
    media = RAIZ / "public" / "media"
    media.mkdir(parents=True, exist_ok=True)
    cache: dict[str, str] = {}

    def foto(arc: str) -> str:
        clave = ("foto", arc)
        if clave in cache:
            return cache[clave]
        p = resolver(arc)
        h = firma(p.resolve(), p.stat().st_mtime_ns)
        ext = ".png" if p.suffix.lower() == ".png" else ".jpg"
        salida = media / f"{h}{ext}"
        if not salida.exists():
            preparar_foto(p, salida)
        rel = f"media/{salida.name}"
        cache[clave] = rel
        return rel

    def video(arc: str, desde: float, hasta: float) -> str:
        clave = ("video", arc, desde, hasta)
        if clave in cache:
            return cache[clave]
        p = resolver(arc)
        h = firma(p.resolve(), p.stat().st_mtime_ns, desde, hasta)
        salida = media / f"{h}.mp4"
        if not salida.exists():
            preparar_video(p, desde, hasta, salida)
        rel = f"media/{salida.name}"
        cache[clave] = rel
        return rel

    for e in plan.get("escenas", []):
        if e.get("tipo") == "collage":
            for fo in e["fotos"]:
                fo["src"] = foto(str(fo["archivo"]))
                fo["origen"] = fo.pop("archivo")
        elif e.get("tipo") == "foto":
            e["src"] = foto(str(e["archivo"]))
            e["origen"] = e.pop("archivo")
        elif e.get("tipo") == "video":
            e["src"] = video(str(e["archivo"]), float(e["desde"]), float(e["hasta"]))
            e["video"] = True
            e["origen"] = e.pop("archivo")
    return plan


def musica_del_usuario(plan: dict) -> Path | None:
    """La canción: la del plan, la de public/assets/music/, o una sintetizada del largo del video."""
    candidatos = []
    if plan.get("musica"):
        r = str(plan["musica"])
        candidatos += [resolver(r), RAIZ / "public" / "assets" / "music" / Path(r).name]
    carpeta = RAIZ / "public" / "assets" / "music"
    if carpeta.exists():
        candidatos += sorted(f for f in carpeta.iterdir() if f.suffix.lower() in MUSICA)
    return next((c for c in candidatos if c.exists()), None)


SFX = SKILL / "sfx"
# El fundido entre escenas de la plantilla (Montaje.tsx): el empuje dura F cuadros (~0,33 s).
F_ENTRE = 10


def cues_sfx(datos: dict) -> list[tuple[float, Path, float]]:
    """Los momentos del kit propio, en segundos del video: el whoosh cuando una escena empieza a
    empujar a la anterior, el pop cuando cae el collage y el cierre cálido al abrir la tarjeta de
    cierre. Los tiempos salen de montaje.json (escenas medidas en cuadros), no de suposiciones."""
    fps = float(datos.get("fps", 30))
    escenas = datos.get("escenas", [])
    cues: list[tuple[float, Path, float]] = []
    for i in range(1, len(escenas)):
        # El whoosh arranca cuando la escena entrante asoma (~6 cuadros dentro del empuje de F).
        t = max(0.0, (escenas[i]["desde"] - F_ENTRE + 6) / fps)
        cues.append((t, SFX / ("deslize_1.wav" if i % 2 else "deslize_2.wav"), 0.16))
    for e in escenas:
        if e.get("tipo") == "collage":
            cues.append(((e["desde"] + 6) / fps, SFX / "pop_1.wav", 0.30))
        elif e.get("tipo") == "tarjeta" and e.get("variante") == "cierre":
            cues.append(((e["desde"] + 4) / fps, SFX / "cierre_1.wav", 0.32))
    return sorted(c for c in cues if c[1].exists())


def preparar_sonido(plan: dict, datos: dict, musica: Path | None) -> dict | None:
    """El bloque `sonido` de montaje.json y los archivos de `public/sonido/`: la música en loop con su
    ganancia por ventanas (fundidos + ducking bajo la voz), la voz en su `voz_desde` y el kit sfx del
    estilo en los cortes — cada uno como pista propia, para que el motor en vivo lo oiga y la línea de
    tiempo las muestre por separado. None si el video no lleva sonido (musica:false, sfx:false, sin voz)."""
    fps = float(datos["fps"])
    total = datos["duracion"]
    dur = total / fps
    voz_rel = None
    voz_abs: Path | None = None
    voz_desde = float(plan.get("voz_desde", 0))
    if plan.get("voz"):
        voz = resolver(str(plan["voz"]))
        if voz.exists():
            voz_rel = a_public(voz, "voz", RAIZ)
            voz_abs = RAIZ / "public" / voz_rel
    sonido: dict = {}
    if musica is not None:
        # Con voz, el compresor lateral la hunde bajo la narración; sin ella, solo los fundidos.
        sonido["musica"] = {
            "src": a_public(musica, "musica", RAIZ),
            "volumen": float(plan.get("musica_volumen", 0.35 if voz_abs else 0.85)),
            "ganancia": ganancia_musica(voz_abs, voz_desde, dur),
        }
    if voz_abs and voz_rel:
        desde_f = max(0, int(round(voz_desde * fps)))
        n = min(total - desde_f, round(duracion_wav(voz_abs) * fps))
        if n > 0:
            sonido["voz"] = {"src": voz_rel, "desde": desde_f, "hasta": desde_f + n,
                             "volumen": float(plan.get("voz_volumen", 1.0))}
    cues = cues_sfx(datos) if plan.get("sfx") is not False else []
    if cues:
        sonido["sfx"] = []
        for t, ruta, ganancia in cues:
            rel = a_public(ruta, ruta.stem, RAIZ)
            n = max(1, round(duracion_wav(RAIZ / "public" / rel) * fps))
            desde = max(0, int(round(t * fps)))
            sonido["sfx"].append({"src": rel, "desde": desde, "hasta": min(total, desde + n),
                                  "volumen": ganancia})
    return sonido or None


def oir(voz: Path) -> list[dict]:
    """Lo que dice la voz y cuándo (el Whisper de Hermit), una vez por archivo de voz: queda en `work/`."""
    cache = RAIZ / "work" / f"transcripcion-{firma(voz.resolve(), voz.stat().st_mtime_ns)}.json"
    cache.parent.mkdir(parents=True, exist_ok=True)
    try:
        return segmentos_de(voz, cache, transcribir)
    except SystemExit as e:
        sys.exit(f"✗ no se pudo medir la voz para los subtítulos (con `\"subtitulos\": false` en plan.json, el video va "
                 f"sin ellos):\n{e}")


def preparar_subtitulos(plan: dict, datos: dict) -> dict | None:
    """El bloque `subtitulos` de montaje.json, lo que dibuja la plantilla: las líneas de la voz medidas palabra a palabra
    como las mide `subtitulos.py` de video-base (su estilo `propio`: la misma letra, los mismos cortes de línea) y las
    medidas de ese estilo en px. Callan donde empieza la tarjeta de cierre, que tiene sus propios textos en el centro, o
    donde acaba el video. None sin voz; con voz el bloque va siempre, sin líneas si el plan las quita
    (`subtitulos: false`): así `final.py` distingue estos videos de los de antes, que los llevan quemados."""
    voz = resolver(str(plan["voz"])) if plan.get("voz") else None
    if voz is None or not voz.exists():
        return None
    ancho, alto, fps = datos["ancho"], datos["alto"], datos["fps"]
    lado = "v" if alto > ancho else "h"
    estilo = ESTILOS_SUB["propio"]
    letra = round(ancho * estilo[f"tam_{lado}"])
    bloque = {"letra": letra, "margen": round(alto * estilo[f"margen_{lado}"]), "espaciado": estilo["espaciado"],
              "contorno": max(round(letra * estilo["contorno"]), 1), "sombra": max(round(letra * estilo["sombra"]), 1),
              "lineas": []}
    if plan.get("subtitulos") is False:
        return bloque
    cierre = next((e["desde"] for e in datos["escenas"] if e.get("variante") == "cierre"), datos["duracion"])
    hasta = cierre / fps
    palabras = [(ini, min(fin, hasta), texto)
                for ini, fin, texto in palabras_tiempo(oir(voz), float(plan.get("voz_desde", 0))) if ini < hasta]
    for grupo in grupos_de_lineas(palabras, estilo, ancho, alto):
        sub = declaracion.subtitulo_medido(f"sub-{len(bloque['lineas']) + 1}",
                                           [(linea(texto).upper(), ini, fin) for ini, fin, texto in grupo])
        # Suena una línea a la vez: si la voz se midió encimada, la siguiente entra cuando acaba la de antes.
        if bloque["lineas"]:
            sub["inicio"] = max(sub["inicio"], bloque["lineas"][-1]["fin"])
        if sub["fin"] > sub["inicio"]:
            bloque["lineas"].append(sub)
    if not bloque["lineas"]:
        print("  ⚠ no se oyó ninguna palabra en la voz: el video sale sin subtítulos", flush=True)
    return bloque


def plantilla_al_dia() -> None:
    """Un proyecto de antes trae una plantilla que no lee lo que el Editor cambia (o que ni dibuja los subtítulos): se
    cambia por la de ahora, que con el mismo montaje dibuja lo mismo, y la suya queda en `work/`."""
    src, nueva = RAIZ / "src", SKILL / "plantilla" / "src"
    suya = src / "Montaje.tsx"
    if (src / "material.ts").exists() and "conMaterial(" in suya.read_text(encoding="utf-8"):
        return
    # Una copia de antes no se pisa: la primera puede ser la que alguien tocó a mano.
    antes, n = RAIZ / "work" / "Montaje-antes.tsx", 1
    antes.parent.mkdir(exist_ok=True)
    while antes.exists():
        n += 1
        antes = antes.with_name(f"Montaje-antes-{n}.tsx")
    shutil.copy2(suya, antes)
    for nombre in ("edicion.ts", "material.ts", "Montaje.tsx"):
        shutil.copy2(nueva / nombre, src / nombre)
    print("  la plantilla del proyecto era de antes y no leía lo que cambias en el Editor: ya es la de ahora (la suya "
          f"quedó en work/{antes.name})", flush=True)


def plantilla_con_tema(tema: str) -> None:
    """Lo que un proyecto necesita para dibujar un tema: su plantilla, si es de antes, y sus dos letras."""
    import temas
    src, nueva = RAIZ / "src", SKILL / "plantilla" / "src"
    if not (src / "Tema.tsx").exists():
        plantilla_al_dia()
        for nombre in ("Tema.tsx", "Root.tsx"):
            shutil.copy2(nueva / nombre, src / nombre)
    fonts = RAIZ / "public" / "assets" / "fonts"
    fonts.mkdir(parents=True, exist_ok=True)
    for letra in temas.LETRAS[tema].values():
        if not (fonts / letra["archivo"]).exists():
            shutil.copy2(BASE.parent / "assets" / "fonts" / letra["archivo"], fonts / letra["archivo"])


def musica_de_fondo(plan: dict, dur: float) -> Path | None:
    """La cama: la canción del usuario o, sin ella, una sintetizada del largo pedido
    (musica.py de video-base, 92 BPM con batería marcada). `musica: false` en el plan es
    «sin música» a propósito: no se sintetiza ni se busca en assets/music. None si no se pudo hacer."""
    if plan.get("musica") is False:
        return None
    musica = musica_del_usuario(plan)
    if musica is not None:
        return musica
    trabajo = RAIZ / "work" / "musica.wav"
    trabajo.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(PY + [str(BASE / "musica.py"), f"{dur:.3f}", str(trabajo)], cwd=RAIZ,
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode or not trabajo.exists():
        print("  ⚠ no se pudo sintetizar la música; el video sale sin cama", flush=True)
        return None
    return trabajo


def batidos_de(musica: Path | None, dur: float) -> list[float]:
    """Los golpes de la música en segundos (batidos.py), para que los cortes caigan en ellos.
    Sin música o sin ritmo claro: lista vacía y el montaje queda como siempre."""
    if musica is None:
        return []
    salida = RAIZ / "work" / "batidos.json"
    salida.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(PY + [str(SKILL / "scripts" / "batidos.py"), str(musica), f"{dur:.2f}", str(salida)],
                       cwd=RAIZ, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode or not salida.exists():
        return []
    try:
        return [float(t) for t in json.loads(salida.read_text(encoding="utf-8")).get("batidos", [])]
    except (json.JSONDecodeError, ValueError):
        return []


# Lo que cada tipo de escena puede durar en cuadros (los mismos límites que valida leer_plan),
# para que el ajuste al ritmo nunca estire ni achique una escena fuera de lo permitido.
LIMITES = {"tarjeta": (30, 240), "foto": (24, 450), "collage": (45, 360)}


def ajustar_al_batido(n: int, cursor: int, fps: int, tipo: str, n_max: int,
                      batidos: list[float]) -> int:
    """Si el final de la escena puede caer sobre un golpe a ≤0,30 s sin salirse de sus límites,
    lo hace; si no, queda como estaba. El inicio ya venía del golpe anterior (o del 0)."""
    if not batidos:
        return n
    fin = (cursor + n) / fps
    golpe = min(batidos, key=lambda b: abs(b - fin))
    if abs(golpe - fin) > 0.30:
        return n
    mn, mx = LIMITES.get(tipo, (24, n_max))
    mx = min(mx, n_max)
    nuevo = round(golpe * fps) - cursor
    return nuevo if mn <= nuevo <= mx else n


def etiqueta(e: dict, k: int) -> str:
    """El nombre de una escena en la línea de tiempo (el Editor y el monitor en vivo): su título si lo trae y, si no,
    su tipo con la posición. Se escribe una vez en `montaje.json` y de ahí lo toman la declaración y la plantilla."""
    titulo = str(e.get("titulo") or "").strip()
    if titulo:
        return titulo
    if e.get("tipo") == "tarjeta":
        return "Cierre" if e.get("variante") == "cierre" else "Intro"
    if e.get("tipo") == "collage":
        return f"Collage {k + 1}"
    return f"{'Video' if e.get('video') else 'Foto'} {k + 1}"


def montaje(plan: dict, preparado: dict, batidos: list[float] | None = None) -> dict:
    """src/montaje.json: las escenas del plan medidas en cuadros, en el formato del video.
    Con `batidos` (segundos de la música), cada corte se acerca al golpe más cercano."""
    ancho, alto = tamano(RAIZ)
    fps = 30
    # El acento del video (marcador de títulos, filetes y barra de avance): plan.json puede pedirlo, si no, menta.
    acento = plan.get("acento")
    if not (isinstance(acento, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", acento)):
        acento = "#8ef0c8"
    salida = {"ancho": ancho, "alto": alto, "fps": fps, "duracion": 0, "acento": acento, "escenas": []}
    batidos = batidos or []
    partes: list[tuple[dict, int, str, int]] = []  # (escena sin tiempos, n cuadros, tipo, tope propio)
    # El `id` de cada escena, del que salen los de sus textos en la declaración: `intro`, `cierre` y `e<n>` por su lugar
    # en el plan, así que poner o quitar la intro no se los cambia a las demás.

    def tarjeta(t: dict) -> None:
        n = max(1, round(float(t.get("segundos", 2.2)) * fps))
        e = {"id": t.get("variante", "intro"), "tipo": "tarjeta", "variante": t.get("variante", "intro"), "titulo": t["titulo"],
             "subtitulo": t.get("subtitulo", "")}
        if t.get("kicker"):
            e["kicker"] = t["kicker"]
        partes.append((e, n, "tarjeta", 240))

    if plan.get("intro"):
        plan["intro"]["variante"] = "intro"
        tarjeta(plan["intro"])
    movs = ["acercar", "alejar", "izquierda", "derecha", "arriba", "abajo"]
    for i, e in enumerate(preparado.get("escenas", [])):
        mov = e.get("mov") or movs[i % len(movs)]
        if e.get("tipo") == "collage":
            n = max(1, round(float(e["segundos"]) * fps))
            partes.append(({"id": f"e{i + 1}", "tipo": "collage", "fotos": [{"src": f["src"], "pie": f.get("pie", "")} for f in e["fotos"]],
                            "titulo": e.get("titulo", ""), "subtitulo": e.get("subtitulo", "")}, n, "collage", 360))
        elif e.get("tipo") == "foto":
            n = max(1, round(float(e["segundos"]) * fps))
            partes.append(({"id": f"e{i + 1}", "tipo": "plano", "src": e["src"], "video": False, "mov": mov,
                            "titulo": e.get("titulo", ""), "subtitulo": e.get("subtitulo", "")}, n, "foto", 450))
        elif e.get("tipo") == "video":
            # La duración real del tramo preparado manda (redondeos de fps), no la pedida.
            real = duracion_video(RAIZ / "public" / e["src"])
            n = max(1, round((real or (float(e["hasta"]) - float(e["desde"]))) * fps))
            partes.append(({"id": f"e{i + 1}", "tipo": "plano", "src": e["src"], "video": True, "mov": mov,
                            "titulo": e.get("titulo", ""), "subtitulo": e.get("subtitulo", "")}, n, "video", n))
    if plan.get("cierre"):
        plan["cierre"]["variante"] = "cierre"
        tarjeta(plan["cierre"])

    cursor = 0
    for j, (e, n, tipo, tope) in enumerate(partes):
        # El final del video no es un corte: la última escena conserva su duración.
        if j < len(partes) - 1:
            n = ajustar_al_batido(n, cursor, fps, tipo, tope, batidos)
        e["desde"], e["hasta"] = cursor, cursor + n
        e["nombre"] = etiqueta(e, j)
        cursor += n
        salida["escenas"].append(e)
    salida["duracion"] = cursor
    return salida


# Dónde cae cada foto del collage (left %, top %), por cuántas son: el de `lugaresDelCollage` de la plantilla
# (src/edicion.ts), que `server/capas-propio.test.ts` compara con este.
LUGARES = {
    "v": {2: [(30, 50), (54, 48)], 3: [(28, 44), (52, 42), (38, 60)], 4: [(26, 42), (56, 40), (32, 62), (60, 60)]},
    "h": {2: [(30, 52), (56, 50)], 3: [(26, 50), (52, 48), (38, 64)], 4: [(22, 46), (48, 44), (30, 66), (60, 64)]},
}


def renglones_del_titulo(datos: dict, e: dict) -> tuple[int, int]:
    """En cuántos renglones pueden partir el título y el subtítulo de la escena `e` al cambiarlos: dos, si el bloque que
    forman no llega a la línea de la voz. Crece hacia arriba desde su lugar, y la línea va justo encima: en horizontal, con
    subtítulo, el título solo tiene uno. El que no se cambia sigue como lo escribió el plan, así que cada uno cuenta con
    los renglones que ese ya ocupa. Con las medidas de `Titulo` en `Montaje.tsx`."""
    ancho, alto = datos["ancho"], datos["alto"]
    vertical = alto > ancho
    subs = datos.get("subtitulos") or {}
    if not subs.get("lineas"):
        return 2, 2
    # Lo que hay entre el lugar del bloque y la tinta de la línea, con su contorno y su sombra.
    libre = subs["margen"] - subs["contorno"] - subs["sombra"] - alto * (0.17 if vertical else 0.09)
    letra = 78 if vertical else 84

    def cabe(titulo: int, subtitulo: int) -> bool:
        return titulo * letra * 1.04 + (14 + subtitulo * 41 if subtitulo else 0) <= libre

    def del_plan(clave: str, util: float, tam: int, fuente: str) -> int:
        ancho_en_letras = max(1, int(util / (declaracion.EM[fuente] * tam)))
        return len(textwrap.wrap(str(e.get(clave) or ""), ancho_en_letras, break_long_words=False, break_on_hyphens=False))

    titulo = del_plan("titulo", ancho * 0.88 - letra * 0.84, letra, "Archivo Black")
    subtitulo = del_plan("subtitulo", ancho * 0.88, 34, "Varela Round")
    de_subtitulo = 2 if cabe(titulo, 2) else 1
    de_titulo = 2 if cabe(2, max(de_subtitulo, subtitulo) if subtitulo else 0) else 1
    return de_titulo, de_subtitulo


def capas_editables(datos: dict) -> list[dict]:
    """Los textos y las líneas de subtítulos que dibuja la plantilla, como capas editables del contrato
    (docs/agents/editor-declaracion.md): el título, el subtítulo y los pies de foto de cada escena como `texto`; la
    tarjeta de apertura o de cierre como `tarjeta`, con sus textos en el orden en que se ven, y cada línea de la voz como
    `subtitulo`, una pieza por palabra. Un texto dura lo que su escena y lleva su id (`e2-titulo`, `e2-pie-1`,
    `intro-tarjeta`); una línea, los cuadros en que se ve, con el suyo (`sub-1`). Van en `montaje.json`, donde la
    plantilla les funde lo que el Editor cambió, y las mismas en la declaración: por eso la huella de un cambio y la caja
    en que cabe son las mismas en los dos lados."""
    ancho, alto, fps = datos["ancho"], datos["alto"], datos["fps"]
    vertical = alto > ancho
    capas: list[dict] = []

    def parte(clase: str, valor, caja: str, lugar: str = "", salto: str = " ") -> str:
        t = escape(salto.join(str(valor or "").split()), quote=False)
        estilo = f' style="{lugar}"' if lugar else ""
        return t and f'<div class="{clase}"{estilo}{caja}>{t}</div>'

    # Las cajas, con las medidas de `Montaje.tsx`. Los títulos y las tarjetas dejan 6 % y 8 % a cada lado. Un título
    # parte en dos renglones, si la línea de la voz le deja lugar (`renglones_del_titulo`); a su ancho se le quita lo que rodea a sus palabras (0,56 em) y el marcador de la última
    # (0,28 em). El de una tarjeta va con un renglón por palabra: esos saltos se declaran, y se editan.
    letra = 78 if vertical else 84
    foto = ancho * 0.92 * (0.38 if vertical else 0.27)
    de_pie = declaracion.caja(foto - 20, 19 if vertical else 21, "Varela Round")
    # El subtítulo va debajo del título, que crece hacia arriba: su lugar es otro, y juntos no se tapan.
    bajo = 17 if vertical else 9
    lugar = {"titulo": f"bottom:{bajo}%", "subtitulo": f"top:calc({100 - bajo}% - 41px)"}
    for e in datos["escenas"]:
        ide, f0, f1 = e["id"], e["desde"], e["hasta"]
        if e["tipo"] == "tarjeta":
            renglones = max(6, len(e["titulo"].split()))
            html = (parte("kicker", e.get("kicker"), declaracion.caja(ancho * 0.84, 30, "Varela Round ancha"))
                    + parte("titulo", e["titulo"], declaracion.caja(ancho * 0.84, 96 if vertical else 88, "Archivo Black",
                                                                   renglones), salto="\n")
                    + parte("subtitulo", e.get("subtitulo"), declaracion.caja(ancho * 0.84, 36, "Varela Round", 2)))
            capas.append(declaracion.tarjeta(f"{ide}-tarjeta", f0, f1, f'<div class="tarjeta" style="left:0;top:0">{html}</div>',
                                             z=10, cls="tarjeta", editable=True))
            continue
        fotos = e.get("fotos", [])
        for n, fo in enumerate(fotos):
            x, y = LUGARES["v" if vertical else "h"][len(fotos)][n]
            if html := parte("pie", fo.get("pie"), de_pie, f"left:{x}%;top:{y}%"):
                capas.append(declaracion.texto(f"{ide}-pie-{n + 1}", f0, f1, html, z=5, cls="pie", editable=True))
        en_titulo, en_subtitulo = renglones_del_titulo(datos, e)
        de_titulo = declaracion.caja(ancho * 0.88 - letra * 0.84, letra, "Archivo Black", en_titulo)
        de_subtitulo = declaracion.caja(ancho * 0.88, 34, "Varela Round", en_subtitulo)
        for k, caja in (("titulo", de_titulo), ("subtitulo", de_subtitulo)):
            if html := parte(k, e.get(k), caja, lugar[k]):
                capas.append(declaracion.texto(f"{ide}-{k}", f0, f1, html, z=10, cls=k, editable=True))
    subs = datos.get("subtitulos") or {}
    for li in subs.get("lineas", []):
        # Los cuadros en que la plantilla la dibuja: desde el primero que llega a su inicio hasta el primero de su fin.
        f0, f1 = (math.ceil(round(li[k] * fps, 6)) for k in ("inicio", "fin"))
        if f1 <= f0:
            continue
        palabras = " ".join(f'<span id="{li["id"]}-{n}">{escape(p["t"], quote=False)}</span>'
                            for n, p in enumerate(li["palabras"], 1))
        # `letra` es el alto entero de la fuente, que en Varela Round son 1,311 em (`ALTO_VARELA` de la plantilla).
        caja = declaracion.caja(ancho - 120, subs["letra"] / 1.311, "Varela Round")
        capas.append(declaracion.subtitulo(li["id"], f0, f1, f'<div style="bottom:{subs["margen"]}px"{caja}>{palabras}</div>',
                                           z=20, cls="linea", editable=True))
    return capas


def con_sus_huecos(preparado: dict, datos: dict) -> dict:
    """Dónde puede el usuario poner otra foto u otro clip desde el Editor (`public/edicion.json` → `material`): en cada
    foto y cada video del montaje, también en las del collage. Deja en `datos` el `material` (una fila por
    sitio, la que lee `conMaterial` de la plantilla), y en cada escena el id de su fila. El hueco sale del archivo del
    usuario, no de su copia en `public/media/`: recortar un video de otra manera no se lo cambia."""
    escenas = preparado.get("escenas", [])
    cosas = [e["fotos"] if e.get("tipo") == "collage" else [e] for e in escenas]
    usos = [{**e, "n": k + 1, "material": [{"clip" if x.get("video") else "foto": str(x["origen"])} for x in xs]}
            for k, (e, xs) in enumerate(zip(escenas, cosas))]
    # El ancla de una escena es lo que dice; sin título, su lugar en el plan.
    suyos, huecos = declaracion.con_huecos(RAIZ, usos, lambda e: e.get("titulo") or e.get("subtitulo") or e["n"], lambda _: True,
                                           [[resolver(str(x["origen"])).resolve() for x in xs] for xs in cosas])
    # Cada cosa va por el nombre de su archivo, también en el Editor: su ruta no sale de `plan.json`. Dos que se llaman igual
    # no se confunden, porque su id ya cuenta la ruta y lo que traen dentro.
    for h in huecos.values():
        h["ref"] = h["fuente"] = h["nombre"] = h["ref"].replace("\\", "/").rsplit("/", 1)[-1]
    por_id = {f"e{k + 1}": items for k, items in suyos.items()}
    filas = []
    for k, e in enumerate(datos["escenas"]):
        en_collage = e["tipo"] == "collage"
        for j, (x, item) in enumerate(zip(e["fotos"] if en_collage else [e], por_id.get(e["id"], []))):
            x["material"] = f"v{k + 1}" if e.get("video") else f"{e['id']}-foto" + (f"-{j + 1}" if en_collage else "")
            filas.append({"id": x["material"], "f0": e["desde"], "f1": e["hasta"], "src": x["src"], "desde": 0,
                          "hueco": item.get("hueco")})
    datos["material"], datos["huecos"] = filas, {id: {"tipo": h["tipo"]} for id, h in huecos.items()}
    return huecos


def declarar(datos: dict, huecos: dict) -> None:
    """
    La línea de tiempo del Editor (`src/edicion.json`): las escenas del montaje ya medidas en cuadros, cada tramo de
    video con su archivo propio, los textos y los subtítulos que dibuja la plantilla, y el audio (voz, música y efectos,
    tal como los dejó `preparar_sonido`). El Editor arma con esto sus carriles (`leerDeclaracion` de server/recortes.ts);
    el MP4 de `out/` es la entrega, no la fuente. El render no la lee (sigue con `montaje.json`, que lleva las mismas
    capas): esto es solo para el Editor.
    """
    escenas = datos.get("escenas", [])
    edicion = {
        "titulo": RAIZ.name, "fps": datos["fps"], "ancho": datos["ancho"], "alto": datos["alto"],
        "duracion": datos["duracion"],
        "escenas": [{"nombre": str(e.get("nombre") or "").strip(), "f0": int(e["desde"]), "f1": int(e["hasta"])}
                    for e in escenas],
        # La fila de video sale de la declaración: los tramos de video del usuario, cada uno con su archivo en
        # public/media/. Sus fotos van como capas de material.
        "videos": [declaracion.material(m["id"], m["f0"], m["f1"], src=m["src"], hueco=m["hueco"])
                   for m in datos["material"] if m["src"].endswith(".mp4")],
        "clips": [declaracion.material(m["id"], m["f0"], m["f1"], hueco=m["hueco"],
                                       html=f'<img{declaracion.marca_de(m["hueco"])} src="{m["src"]}">')
                  for m in datos["material"] if not m["src"].endswith(".mp4")] + datos.get("capas", []),
        "huecos": huecos,
    }
    if lineas := (datos.get("subtitulos") or {}).get("lineas"):
        edicion["subtitulos"] = lineas
    if datos.get("sonido"):
        edicion["sonido"] = datos["sonido"]
    declaracion.escribir(RAIZ / "src" / "edicion.json", edicion)


def armar(plan: dict, total: float) -> dict:
    """Todo lo de antes del render: el material preparado, el montaje medido con su sonido (`src/montaje.json`, lo que
    dibuja la plantilla) y su declaración para el Editor. `total`, los segundos que suma el plan. Devuelve el montaje."""
    preparado = preparar(plan)
    # La cama se resuelve una vez: de ella salen los golpes para cortar a ritmo y el audio final.
    # El largo estimado del plan basta para sintetizarla; el -stream_loop de la mezcla la repite si falta.
    musica = musica_de_fondo(plan, total)
    datos = montaje(plan, preparado, batidos_de(musica, total + 1))
    plantilla_al_dia()
    huecos = con_sus_huecos(preparado, datos)
    # El sonido va dentro de la composición (pistas de música, voz y efectos): el motor en vivo lo oye
    # y la línea de tiempo lo muestra. Se prepara antes de escribir montaje.json para que la primera
    # versión en vivo ya salga con sonido.
    sonido_datos = preparar_sonido(plan, datos, musica)
    if sonido_datos:
        datos["sonido"] = sonido_datos
    # Los subtítulos de la voz también van dentro de la composición: nadie los quema después sobre el MP4.
    subs = preparar_subtitulos(plan, datos)
    if subs is not None:
        datos["subtitulos"] = subs
    datos["capas"] = capas_editables(datos)
    guardar_json(RAIZ / "src" / "montaje.json", datos, indent=None, salto=False)
    declarar(datos, huecos)  # la línea de tiempo del Editor, del montaje medido (no del MP4)
    cambiados.al_dia(RAIZ)  # lo que el usuario puso desde el Editor: si falta un archivo, para aquí
    return datos


def leer_json() -> dict:
    """plan.json tal cual, para saber si es de un tema. Lo que falle de su forma lo dice quien lo revisa."""
    try:
        plan = json.loads((RAIZ / "plan.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}
    return plan if isinstance(plan, dict) else {}


def con_tema(plan: dict, revisa: bool, solo_arma: bool) -> None:
    """El video de un plan con `tema`, de principio a fin."""
    import director
    import temas
    h = sys.modules[__name__]
    if errores := director.errores_de(plan, h):
        sys.exit("✗ plan.json:\n  " + "\n  ".join(errores))
    if revisa:
        datos = director.montar(plan, h, borrador=True)
        director.resumen(plan, datos, h)
    else:
        print("plan.json bien. Preparando el material, la música y las escenas…", flush=True)
        datos = director.armar(plan, h)
    dur = datos["duracion"] / datos["fps"]
    for aviso in director.avisos(plan, datos, h):
        print(f"· Aviso: {aviso}")
    print(f"{plan['tema']}, {plan['luz']}: {len(datos['escenas'])} escenas, {dur:.1f} s, formato {formato(RAIZ)}.", flush=True)
    if revisa:
        print("plan.json bien. Ya puedes lanzar hacer.py de fondo")
        return
    if solo_arma:
        print("Armado sin render: mira cuadros con cuadros.cjs")
        return
    print(f"  render ({datos['duracion']} cuadros)…", flush=True)
    correr(PY + [str(SKILL / "scripts" / "terminar.py"), ".", "--sin-portada"], "el render")
    portada = RAIZ / "portada.png"
    portada.unlink(missing_ok=True)
    if datos["alto"] > datos["ancho"]:
        # De respaldo, hasta la etapa Portada: la imagen con que abre el video, limpia, con la letra y el color de su tema.
        primera = datos["escenas"][0]["piezas"][0]
        titulo = str(plan.get("titulo") or datos["escenas"][0]["nombre"])
        subprocess.run(["node", str(BASE / "portada_sin_ia.mjs"), f"public/{primera['src']}", str(portada), "--titulo", titulo,
                        "--fuente", str(BASE.parent / "assets" / "fonts" / temas.LETRAS[plan["tema"]]["titulo"]["archivo"]),
                        "--color", "#fffaf0"], cwd=RAIZ, check=False)
        if portada.exists():
            correr(["node", str(BASE / "portada.mjs"), "out/final.mp4", str(portada)], "la portada")
    if plan.get("version") == "historia" or plan.get("monetizar"):
        import monetizar
        monetizar.al_final(RAIZ / "out" / "final.mp4")
    print("  la hoja de contacto…", flush=True)
    correr(["node", str(BASE / "hoja.mjs"), "out/final.mp4", "revision/hoja.png", "--cada", "1.5"], "la hoja")
    print(f"✓ listo: out/final.mp4 ({dur:.0f} s). Mira revision/hoja.png entera: cada foto en su momento, los títulos leídos, "
          "nadie cortado ni tapado. El audio se comprobó por cifras, no se oyó.")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    revisa = "--revisa" in args
    solo_arma = "--arma" in args
    if [a for a in args if a not in ("--revisa", "--arma")]:
        sys.exit(__doc__)
    if not (RAIZ / "remotion.config.ts").exists():
        sys.exit("Córrelo desde la raíz del proyecto (la carpeta que dejó nuevo.py, donde está remotion.config.ts).")
    crudo = leer_json()
    if "tema" in crudo:
        return con_tema(crudo, revisa, solo_arma)
    if (RAIZ / "tema.pide").exists():
        import temas
        sys.exit(f"✗ plan.json: falta `tema` ({', '.join(temas.TEMAS)}) y `luz` ({', '.join(temas.LUCES)}): elígelos por el "
                 "material y dilo en la respuesta")
    plan, errores = leer_plan()
    if errores:
        sys.exit("✗ plan.json:\n  " + "\n  ".join(errores))
    resumen(plan)
    escenas = plan["escenas"]
    total = sum(float(e.get("segundos", (float(e["hasta"]) - float(e["desde"])) if e.get("tipo") == "video" else 2.2))
                for e in escenas)
    for clave in ("intro", "cierre"):
        if plan.get(clave):
            total += float(plan[clave].get("segundos", 2.2))
    print(f"plan.json bien: {len(escenas)} escenas, ~{total:.0f} s, formato {formato(RAIZ)}.", end="")
    if revisa:
        print(" Ya puedes lanzar hacer.py de fondo")
        return
    print(" Preparando…", flush=True)
    datos = armar(plan, total)
    if solo_arma:
        return
    dur = datos["duracion"] / datos["fps"]
    print(f"  render ({datos['duracion']} cuadros)…", flush=True)
    correr(PY + [str(SKILL / "scripts" / "terminar.py"), ".", "--sin-portada"], "el render")
    # La portada de un render anterior no se pega a este video: sale de este video, y la etapa Portada queda
    # pendiente solo cuando el nuevo ya está. Si el render falla, la vieja sigue con el video viejo.
    (RAIZ / "portada.png").unlink(missing_ok=True)
    # Si el agente no trae portada propia, la de respaldo (PORTADA.md): un cuadro del video con el título
    # del primer momento en Archivo Black y la menta del estilo — el video nunca sale sin portada. La etapa
    # Portada la puede cambiar por la generada con IA: se vuelve a estampar con portada.mjs y listo.
    if datos["alto"] > datos["ancho"]:
        portada = RAIZ / "portada.png"
        titulo = next((str(e.get("titulo") or e.get("subtitulo") or "").strip()
                       for e in escenas if str(e.get("titulo") or e.get("subtitulo") or "").strip()),
                      str((plan.get("intro") or {}).get("titulo") or "").strip() or RAIZ.name)
        if not portada.exists():
            subprocess.run(["node", str(BASE / "portada_sin_ia.mjs"), "out/final.mp4", str(portada),
                            "--titulo", titulo,
                            "--fuente", str(BASE.parent / "assets" / "fonts" / "ArchivoBlack-Regular.ttf"),
                            "--color", "#8ef0c8"], cwd=RAIZ, check=False)
        if portada.exists():
            correr(["node", str(BASE / "portada.mjs"), "out/final.mp4", str(portada)], "la portada")
    print("  la hoja de contacto…", flush=True)
    correr(["node", str(BASE / "hoja.mjs"), "out/final.mp4", "revision/hoja.png", "--cada", "1.5"], "la hoja")
    if (datos.get("subtitulos") or {}).get("lineas"):
        print("  los subtítulos ya van dentro del video: no corras subtitulos.py sobre él, saldrían dobles")
    print(f"✓ listo: out/final.mp4 ({dur:.0f} s). Mira revision/hoja.png: cada foto o video debe verse en su momento y "
          "los títulos leerse. El audio se comprobó por cifras (masterizar y comprobar), no se oyó.")


if __name__ == "__main__":
    main()
