"""
Une los clips de un video de Flow (frutinovela y los estilos con `clips: true` — el proceso común está en NOVELA.md)
en el video final. Se corre desde la raíz del proyecto (o con `--en <carpeta>`, la ruta de `Carpeta:`):

    python <base>/scripts/unir.py <nombre> --estilo <estilo> [--en <carpeta>] [--formato vertical|horizontal]
        [--duracion 30|45|1:30|2 min] [--sin-subtitulos] [--sin-recortar] [--hasta NN=s ...] [--forzar]
        [--sin-cache]

Toma `clips/esc-*.mp4` en orden y transcribe cada uno con el Whisper de Hermit. Corta el final muerto de cada clip, el
segundo o dos en que nadie habla ni se mueve, a 0,35 s de su última palabra, salvo `--sin-recortar`. `--hasta 03=7.6`
acaba el clip `esc-03` en ese segundo, en vez de su corte: para lo que pasa tras la última palabra (los golpes en la
puerta del cliffhanger). Si el proyecto tiene `recortes.json` (lo escribe el editor de la app), cada clip puede llevar
`desde` (segundos de inicio a quitar), `hasta` (fin absoluto, en vez del corte), `quita` (pedazos del medio a eliminar,
como rangos [a, b] en segundos del clip: la tijera del editor), `cortes` (puntos donde el clip se parte en bloques
propios, cada uno con su `transicion`) y `transicion` (una de TRANSICIONES,
para el borde con el siguiente clip: la unión pasa a ser una cadena xfade). Con `--duracion`,
recorta por el final hasta esa duración, sin dejar un clip de menos de 2 s; si los clips no llegan, avisa y no estira. Los lleva al
tamaño del formato (Veo da 720p) a 30 fps, limpia el fondo de cada clip (`sonido.py`), une su audio y
lo masteriza (`masterizar.mjs`, −14 LUFS y −1 dBTP). Deja lo que dicen en `revision/transcripcion.txt`, para compararlo con el guion, y salvo `--sin-subtitulos`
lo pone encima en bloques de hasta tres palabras, con la más larga en amarillo. Las escenas con `voces/esc-NN.json`
suenan con la voz TTS fija de cada personaje (`voces/personajes.json`, voz_tts.py) y sus subtítulos son
el guion mismo. Deja `out/<estilo>-<nombre>.mp4`. Si no cambió nada de lo que define ese MP4 (`clave_exportar`), lo
deja como está y acaba al momento; si cambió, la capa de subtítulos y textos (`revision/overlays.mov`) se reutiliza si no
cambió lo que la dibuja, y el video se codifica una sola vez (`montar_y_codificar`). `--sin-cache` lo hace todo de nuevo.
"""

import functools
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
from fractions import Fraction
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"

# Id de fuente del registro global (`shared/fuentes.ts`, el mismo que `FUENTES_TEXTO`) → familia con que
# fontconfig registra cada TTF de `assets/fonts`. `inter` no está: cada estilo de subtítulo lleva su peso.
FAMILIA_FUENTE = {
    "anton": "Anton",
    "archivo": "Archivo Black",
    "bebas": "Bebas Neue",
    "varela": "Varela Round",
    "courier": "Courier Prime",
    "figtree": "Figtree",
    "jbmono": "JetBrains Mono",
    "marcador": "Permanent Marker",
    "lilita": "Lilita One",
    "silkscreen": "Silkscreen",
    "newsreader": "Newsreader",
    "playfair": "Playfair Display",
    "arimo": "Arimo",
    "bodoni": "Bodoni Moda",
    "caveat": "Caveat",
    "archivo-var": "Archivo",
}
sys.path.insert(0, str(BASE))
from sonido import LIMPIAR  # la limpieza del audio de los clips de Veo, de video-base

# `--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit: el proyecto no depende del directorio donde se
# corra; sin ella, el directorio actual.
_en = sys.argv[sys.argv.index("--en") + 1] if "--en" in sys.argv[:-1] else ""
PROYECTO = Path(_en).resolve() if _en else Path.cwd()
# La carpeta de las skills no es un proyecto: los clips y el video no los vería nadie.
if PROYECTO == SKILL.parent or SKILL.parent in PROYECTO.parents:
    sys.exit(f"{PROYECTO} es la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")
FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080), "cuadrado": (1080, 1080)}
FPS = 30
PALABRAS = 3
# Lo que queda del clip tras su última palabra, y lo menos que dura un clip cortado.
MARGEN = 0.35
MINIMO = 2.0
# Lo menos que queda de un tramo del clip tras los cortes de la tijera (los pedacitos más chicos se pierden).
MIN_PEDAZO = 0.2
# Transiciones de `recortes.json` (las de xfade de ffmpeg) y su duración; un borde sin transición elegida pasa con
# un fundido de 20 ms — indistinguible de un corte, pero deja usar xfade en toda la cadena.
TRANSICIONES = {"fade", "fadeblack", "fadewhite", "dissolve", "slideleft", "slideright", "slideup", "slidedown", "circleopen", "circleclose", "pixelize", "radial"}
TRANSICION_DUR = 0.4
CORTE_SUTIL = 0.02
# La tasa, el tope y el búfer de video de cada preset de exportación («auto» va por calidad, CRF 18).
TASAS = {"alta": ("12M", "15M", "24M"), "media": ("6M", "8M", "12M"), "ligera": ("3M", "4M", "6M")}
RECORTES = PROYECTO / "recortes.json"


def _emitir_progreso(pct: int, etapa: str) -> None:
    print(f"HERMIT_PROGRESO: {max(0, min(100, int(pct)))}|{etapa}", flush=True)


def _etapa(nombre: str, desde: float, detalle: str = "") -> float:
    """Apunta lo que tardó una etapa, en segundos de reloj desde `desde` (`time.perf_counter()`), y devuelve el
    instante en que acabó: así la siguiente empieza donde esta terminó. Sale como `HERMIT_ETAPA: <nombre>|<s>[|<detalle>]`
    en `revision/rearmar.log`, y `server/recortes.ts` lo junta en `etapas` de `revision/rearmar.json` (Spec 21: medir
    cada paso antes de acelerarlo). Solo mide: no cambia lo que se hace."""
    ahora = time.perf_counter()
    print(f"HERMIT_ETAPA: {nombre}|{ahora - desde:.3f}" + (f"|{detalle}" if detalle else ""), flush=True)
    return ahora


def ffmpeg(*args: str) -> None:
    # -nostdin: dentro de un ciclo de la shell, ffmpeg se come la entrada del ciclo.
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", *args], check=True)


def ffmpeg_progreso(*args: str, total_dur: float = 0.0, pct_ini: int = 0, pct_fin: int = 100, etapa: str = "Procesando", cwd: Path | None = None, stdin=None) -> None:
    cmd = ["ffmpeg", "-nostdin", "-y", "-v", "error", "-progress", "pipe:1", "-nostats", *args]
    _emitir_progreso(pct_ini, etapa)
    proc = subprocess.Popen(cmd, stdin=stdin, stdout=subprocess.PIPE, stderr=None, text=True, cwd=str(cwd) if cwd else None)
    last_pct = pct_ini
    assert proc.stdout is not None
    for line in proc.stdout:
        ln = line.strip()
        if total_dur > 0.05 and (ln.startswith("out_time_us=") or ln.startswith("out_time_ms=")):
            try:
                val = int(ln.split("=", 1)[1])
                sec = val / 1_000_000.0
                pct = int(pct_ini + min(1.0, max(0.0, sec / total_dur)) * (pct_fin - pct_ini))
                if pct > last_pct:
                    last_pct = pct
                    _emitir_progreso(pct, etapa)
            except ValueError:
                pass
    rc = proc.wait()
    if rc != 0:
        raise subprocess.CalledProcessError(rc, cmd)


def _render_overlay(props_p: Path, destino: Path) -> bool:
    """La capa de subtítulos y textos (Remotion, `overlays/render.mjs`) para superponerla al video. El render
    imprime su avance real a stdout como `HERMIT_OVERLAY: <0..1>` y aquí se lleva al tramo 15..30 de la barra:
    así el export muestra qué está haciendo en vez de quedarse clavado en un punto. Si `destino` ya es la capa de
    estas props, el render la reutiliza al momento; `--sin-cache` lo obliga a dibujarla de nuevo. Devuelve si terminó
    bien."""
    _emitir_progreso(15, "Preparando subtítulos y textos")
    sin_cache = ["--sin-cache"] if "--sin-cache" in sys.argv else []
    proc = subprocess.Popen(
        ["node", str(SKILL / "overlays" / "render.mjs"), str(props_p), str(destino), *sin_cache],
        stdout=subprocess.PIPE, stderr=None, text=True, encoding="utf-8", errors="replace",
        cwd=str(SKILL / "overlays"),
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        ln = line.strip()
        m = re.match(r"^HERMIT_OVERLAY:\s*([0-9]*\.?[0-9]+)", ln)
        if m:
            frac = min(1.0, max(0.0, float(m.group(1))))
            _emitir_progreso(int(15 + frac * 15), "Renderizando subtítulos y textos")
        elif ln:
            print(ln, flush=True)
    return proc.wait() == 0


# Cada clip se mide con ffprobe una vez por export: el montaje pregunta su duración y si tiene audio muchas veces, y cada
# pregunta era un ffprobe (unos 50 ms: segundos en un proyecto de 60 clips).
@functools.cache
def con_audio(clip: Path) -> bool:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(clip)], capture_output=True, text=True)
    return bool(r.stdout.strip())


@functools.cache
def duracion(clip: Path) -> float:
    """La de su imagen: el audio de Flow dura 8,04 s y la imagen 8,0, y cortar en la del archivo adelantaba el audio un
    cuadro por clip (y el video salía con menos fotogramas de los que dice su duración)."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration:format=duration", "-of", "default=nw=1:nk=1", str(clip)], capture_output=True, text=True, check=True)
    valores = [float(v) for v in r.stdout.split() if v.replace(".", "", 1).isdigit()]
    return valores[0]


@functools.cache
def rejilla(clip: Path, fps: int) -> tuple[int, int]:
    """El primer cuadro de la imagen del clip y el que sigue al último, contados en la rejilla de `fps` por segundo
    desde el tiempo 0 del archivo: los que da `fps` sobre el clip entero (redondea al cuadro más cercano)."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=start_time", "-of", "default=nw=1:nk=1", str(clip)], capture_output=True, text=True, check=True)
    try:
        inicio = Fraction(r.stdout.strip())
    except ValueError:  # N/A
        inicio = Fraction(0)
    return _redondo(inicio * fps), _redondo((inicio + Fraction(str(duracion(clip)))) * fps)


def _redondo(x: Fraction) -> int:
    """Al entero más cercano, los medios hacia arriba: como FFmpeg pasa un tiempo a cuadros (`av_rescale_q`)."""
    return math.floor(x + Fraction(1, 2))


def _cuadro(t: float, fps: int) -> int:
    """El primer cuadro de la rejilla de `fps` en o después de `t`, escrito como va en el grafo (milésimas): el que un
    `trim` que empieza o acaba en `t` deja o quita."""
    return math.ceil(Fraction(f"{t:.3f}") * fps)


def segundos(texto: str) -> float:
    """Los segundos de `--duracion`: «30», «30 s», «1:30», «2 min»."""
    t = texto.strip().lower().replace(",", ".")
    m = re.fullmatch(r"(?:(\d+):)?(\d+(?:\.\d+)?)\s*(s|seg|segundos?|m|min|minutos?)?", t)
    if not m:
        sys.exit(f'--duracion no se entiende: "{texto}". Usa segundos o minutos, por ejemplo 30 s o 2 min.')
    n = float(m.group(2)) * (60 if m.group(3) and m.group(3).startswith("m") else 1)
    return n + (int(m.group(1)) * 60 if m.group(1) else 0)


def corte(clip: Path, segmentos: list[dict]) -> float:
    """
    Dónde acaba el clip: poco después de su última palabra. Veo deja de 1 a 2 s al final en que nadie habla ni se mueve,
    y con ruido de fondo, así que el silencio no se puede medir: se corta en lo que oye Whisper. Sin voz, entero. En un
    cuadro exacto, para que los fotogramas cuadren.
    """
    total = duracion(clip)
    if not segmentos:
        return total
    return min(total, round(max(segmentos[-1]["end"] + MARGEN, MINIMO) * FPS) / FPS)


def quita(segs: list[list[float]], a: float, b: float) -> list[list[float]]:
    """Los tramos que quedan al sacar de `segs` el rango [a, b] (segundos de la fuente del clip)."""
    out = []
    for s, e in segs:
        if b <= s or a >= e:
            out.append([s, e])
            continue
        if a > s:
            out.append([s, a])
        if b < e:
            out.append([b, e])
    return out


def cargar_audios() -> list[dict]:
    """Lee pistas de audio desprendidas/música desde recortes.json v2."""
    crudo = json.loads(RECORTES.read_text(encoding="utf-8")) if RECORTES.exists() else {}
    arr = crudo.get("audios") if isinstance(crudo, dict) else None
    if not isinstance(arr, list):
        return []
    audios: list[dict] = []
    for a in arr:
        if not isinstance(a, dict):
            continue
        src = a.get("src")
        if not isinstance(src, str) or not src.strip():
            continue
        ruta = Path(src)
        if not ruta.is_absolute():
            ruta = (PROYECTO / ruta).resolve()
        else:
            ruta = ruta.resolve()
        if not ruta.exists():
            print(f"Aviso: audio no encontrado, se omite: {src}")
            continue
        inicio = float(a["inicio"]) if isinstance(a.get("inicio"), (int, float)) and a["inicio"] > 0 else 0.0
        fin = float(a["fin"]) if isinstance(a.get("fin"), (int, float)) and a["fin"] > inicio else 0.0
        en = float(a["en"]) if isinstance(a.get("en"), (int, float)) and a["en"] > 0 else 0.0
        vol = float(a["volumen"]) if isinstance(a.get("volumen"), (int, float)) else 1.0
        vol = max(0.0, min(2.0, vol))
        silencio = bool(a.get("silencio")) or vol <= 0.001
        fade_in = max(0.0, min(10.0, float(a.get("fadeIn", 0) or 0)))
        fade_out = max(0.0, min(10.0, float(a.get("fadeOut", 0) or 0)))
        ducking = max(0.0, min(0.95, float(a.get("ducking", 0) or 0)))
        origen = a.get("origenClip") if isinstance(a.get("origenClip"), str) and a.get("origenClip") else None
        item = {
            "src": ruta,
            "inicio": inicio,
            "fin": fin,
            "en": en,
            "volumen": 0.0 if silencio else vol,
            "silencio": silencio,
            "fadeIn": fade_in,
            "fadeOut": fade_out,
            "ducking": ducking,
        }
        if origen:
            item["origenClip"] = origen
        audios.append(item)
    return audios


def dentro(segs: list[list[float]], a: float, t: float) -> float:
    """Lo que el clip lleva en la salida cuando va por el segundo `t` de su fuente, dentro del tramo que empieza en `a`."""
    return sum(bb - aa for aa, bb in segs if bb <= a) + (t - a)


def recorte_txt(segs: list[list[float]], total: float) -> str:
    """La nota del renglón de `transcripcion.txt`: el primer y último segundo que quedan (el `finAuto` del editor
    lee el último) y cuántos pedazos se cortaron del medio."""
    a0, b1 = segs[0][0], segs[-1][1]
    if len(segs) == 1 and a0 <= 0.01 and b1 >= total - 0.01:
        return ""
    extra = f", {len(segs) - 1} cortes dentro" if len(segs) > 1 else ""
    return f", recorte {a0:.1f}-{b1:.1f}{extra}"


def _atempo_chain(vel: float) -> list[str]:
    """FFmpeg atempo acepta 0.5..2.0 por instancia; encadena factores para cubrir 0.25..4.0."""
    chain: list[str] = []
    v = vel
    while v > 2.0 + 1e-4:
        chain.append("atempo=2.0")
        v /= 2.0
    while v < 0.5 - 1e-4:
        chain.append("atempo=0.5")
        v /= 0.5
    if abs(v - 1.0) > 1e-3:
        chain.append(f"atempo={v:.4f}")
    return chain


def _kf_expr(kfs: list[dict], key: str, default: float) -> str:
    """Expresión lineal por tramos en función de `t` de ffmpeg para keyframes de transformación."""
    pts = sorted([(float(k["t"]), float(k.get(key, default) if k.get(key) is not None else default)) for k in kfs], key=lambda x: x[0])
    if not pts:
        return f"{default:.4f}"
    if len(pts) == 1:
        return f"{pts[0][1]:.4f}"
    expr = f"{pts[-1][1]:.4f}"
    for i in range(len(pts) - 2, -1, -1):
        t0, v0 = pts[i]
        t1, v1 = pts[i + 1]
        dt = max(0.001, t1 - t0)
        lerp = f"({v0:.4f}+({v1 - v0:.4f})*min(1,max(0,(t-{t0:.3f})/{dt:.3f})))"
        expr = f"if(lt(t,{t1:.3f}),{lerp},{expr})"
    return f"if(lt(t,{pts[0][0]:.3f}),{pts[0][1]:.4f},{expr})"


def _filtro_visual(filtro: str, inten: float) -> str:
    """Cadena ffmpeg para presets visuales/color con intensidad configurable (0..1)."""
    k = max(0.0, min(1.0, inten))
    if k <= 0.005 or filtro in ("", "ninguno"):
        return ""
    if filtro == "calido":
        return f"colorbalance=rs={0.18 * k:.3f}:gs={0.04 * k:.3f}:bs={-0.15 * k:.3f}"
    if filtro == "frio":
        return f"colorbalance=rs={-0.14 * k:.3f}:bs={0.20 * k:.3f}"
    if filtro == "vivido":
        return f"eq=saturation={1.0 + 0.55 * k:.3f}:contrast={1.0 + 0.15 * k:.3f}"
    if filtro == "cinematografico":
        return f"eq=contrast={1.0 + 0.18 * k:.3f}:saturation={max(0.1, 1.0 - 0.12 * k):.3f},colorbalance=bs={0.08 * k:.3f}:rh={0.08 * k:.3f}"
    if filtro == "bn":
        return f"hue=s={max(0.0, 1.0 - k):.3f}"
    if filtro == "sepia":
        return (
            f"colorchannelmixer=rr={1.0 - k + 0.393 * k:.3f}:rg={0.769 * k:.3f}:rb={0.189 * k:.3f}"
            f":gr={0.349 * k:.3f}:gg={1.0 - k + 0.686 * k:.3f}:gb={0.168 * k:.3f}"
            f":br={0.272 * k:.3f}:bg={0.534 * k:.3f}:bb={1.0 - k + 0.131 * k:.3f}"
        )
    if filtro == "vigneta":
        return f"vignette=angle='PI/{max(1.8, 5.2 - 2.4 * k):.3f}'"
    return ""


def unir(clips: list[Path], partes: list[list[tuple[float, float]]], bordes: list[tuple[str, float]] | None, ancho: int, alto: int, audios: list[dict] | None = None, audios_extra: list[dict] | None = None, voz_rangos: list[tuple[float, float]] | None = None, piezas_meta: list[dict] | None = None, fps_salida: int = FPS, limpiar_audio: bool = True) -> tuple[list[str], str, str, str]:
    """El montaje: todos al mismo tamaño, fps y audio. `partes[i]` son los tramos del clip i que quedan, en segundos de su
    fuente (los pedazos que dejó el editor tras recortar): se sueldan en orden y luego los clips van uno tras otro.
    Un clip sin audio va con silencio. Con `bordes`, la unión es una cadena xfade/acrossfade; sin ella, concat.
    `audios[i]` ajusta el audio original (volumen/silencio/fade). `audios_extra` son pistas extra (música). Devuelve
    las entradas de ffmpeg, el grafo y sus salidas de video y de audio, para `montar_y_codificar`."""
    # Las piezas del mismo clip repiten su archivo: una sola entrada de ffmpeg por ruta.
    unicos = []
    for c in clips:
        if c not in unicos:
            unicos.append(c)
    entrada = [unicos.index(c) for c in clips]
    entradas = [a for c in unicos for a in ("-i", str(c))]
    extras = []
    for ex in (audios_extra or []):
        if ex.get("silencio"):
            continue
        vol_ex = float(ex.get("volumen", 1.0) if ex.get("volumen") is not None else 1.0)
        if vol_ex <= 0.001:
            continue
        ruta = Path(str(ex.get("ruta") or ex.get("src") or ""))
        if not ruta.is_absolute():
            ruta = (PROYECTO / ruta)
        if ruta.exists():
            extras.append({**ex, "ruta": ruta, "volumen": vol_ex})
    for ex in extras:
        entradas += ["-i", str(ex["ruta"])]
    audio_de: dict = {}

    def hay_audio(c: Path) -> bool:
        if c not in audio_de:
            audio_de[c] = con_audio(c)
        return audio_de[c]

    duras = []
    for i, segs in enumerate(partes):
        meta = (piezas_meta[i] if piezas_meta and i < len(piezas_meta) else {}) or {}
        vel = max(0.25, min(4.0, float(meta.get("velocidad", 1.0) or 1.0)))
        duras.append(sum(b - a for a, b in segs) / (1.0 if meta.get("congelarEn") is not None else vel))
    filtros = []
    n = len(clips)
    # Con `bordes`, la imagen de cada pieza empieza en `arranque[i]`: el cuadro de la salida donde empieza su audio (el
    # `offset` de su xfade, redondeado como FFmpeg). xfade empieza en el primer cuadro de lo unido que llega a ese punto.
    # Si no hay ninguno, el fundido no empieza nunca y FFmpeg (de 6.1 a 8.0) sigue con la pieza siguiente desde el
    # tiempo 0: lo que viene detrás se pierde y el video se congela (#126). Antes la imagen de cada pieza eran solo los
    # cuadros de su recorte, que pueden ser casi uno menos que su audio, y sin transición elegida el borde solapa 20 ms
    # de audio (`CORTE_SUTIL`) pero al menos un cuadro de imagen: en cada borde la imagen se quedaba más atrás del audio,
    # hasta no llegar al siguiente. Ahora cada pieza da los cuadros que pide su lugar en la salida (`pide`), hasta el
    # último de su fundido con la siguiente: los de su recorte y, si faltan, los que siguen en su clip. Si el clip ya
    # no tiene más, su último cuadro se queda los que falten (uno o dos) y la imagen no se adelanta al audio.
    arranque = [0]
    if bordes is not None:
        acc = duras[0]
        for i in range(1, n):
            off = acc - bordes[i - 1][1]
            arranque.append(_redondo(Fraction(f"{off:.3f}") * fps_salida))
            acc = off + duras[i]
    for i, (c, segs) in enumerate(zip(clips, partes)):
        inp = entrada[i]
        k = len(segs)
        cfg = (audios[i] if audios and i < len(audios) else {}) or {}
        meta = (piezas_meta[i] if piezas_meta and i < len(piezas_meta) else {}) or {}
        vel = max(0.25, min(4.0, float(meta.get("velocidad", 1.0) or 1.0)))
        reversa = bool(meta.get("reversa"))
        cong = meta.get("congelarEn")
        crop_cfg = meta.get("crop")
        color_cfg = meta.get("color") or {}
        kfs = meta.get("keyframes") or []
        oculto = bool(meta.get("videoOculto"))
        vol = max(0.0, min(2.0, float(cfg.get("volumen", 1))))
        mudo = bool(cfg.get("silencio")) or vol <= 0.001 or cong is not None
        fade_in = max(0.0, min(float(cfg.get("fadeIn", 0) or 0), max(duras[i] - 0.05, 0.0)))
        fade_out = max(0.0, min(float(cfg.get("fadeOut", 0) or 0), max(duras[i] - 0.05, 0.0)))
        a_off = float(cfg.get("audioOffset", 0) or 0)
        clip_dur = duracion(c)
        d = duras[i]
        pide = 0
        if bordes is not None and i < n - 1:
            pide = arranque[i + 1] - arranque[i] + max(1, _redondo(Fraction(f"{bordes[i][1]:.3f}") * fps_salida))
        # Lo que dura la imagen de una pieza que se hace de un cuadro fijo (congelada, oculta): al menos `d`, y al menos
        # `pide` cuadros. Un `color` o un `trim=duration` de `dv` dan al menos ceil(dv × fps) cuadros.
        dv = max(d, math.ceil(pide * 1000 / fps_salida) / 1000)
        fijos = math.ceil(Fraction(f"{max(dv, 0.01):.3f}") * fps_salida)
        if cong is not None:
            cuadros = fijos
            t_f = max(0.0, min(clip_dur - 0.05, float(cong)))
            filtros.append(f"[{inp}:v]trim=start={t_f:.3f}:end={t_f + 0.08:.3f},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={dv:.3f},trim=duration={dv:.3f}[cv{i}]")
            filtros.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={max(d, 0.01):.3f},asetpts=PTS-STARTPTS[ca{i}]")
        else:
            # Cada tramo se corta en la rejilla de cuadros de la salida (`fps` antes de `trim`): así da justo los cuadros
            # de su rango, sea cual sea la tasa del clip. Cortado antes de llevarlo a `fps`, uno de 24 o de 60 daba uno
            # más o uno menos según dónde cayera el corte. En un clip ya a esa tasa son los mismos cuadros que antes.
            k0, k1 = rejilla(c, fps_salida)
            tramos = [[_cuadro(a, fps_salida), _cuadro(b, fps_salida)] for a, b in segs]
            propios = sum(max(0, min(z, k1) - max(y, k0)) for y, z in tramos)
            v = Fraction(f"{vel:.4f}") if abs(vel - 1.0) > 0.01 else Fraction(1)
            # Los que faltan para `pide`, tras la velocidad: el `fps` de abajo deja la parte entera de cuadros / velocidad.
            falta = max(0, math.ceil(pide * v) - propios)
            if falta and reversa:  # al revés, lo que sigue en el clip es lo que va antes del primer tramo
                tramos[0][0] = max(k0, min(tramos[0][0], k1) - falta)
            elif falta:
                tramos[-1][1] = min(k1, max(tramos[-1][1], k0) + falta)
            propios = sum(max(0, min(z, k1) - max(y, k0)) for y, z in tramos)
            cuadros = math.floor(propios / v)
            for j, (a, b) in enumerate(segs):
                y, z = tramos[j]
                filtros.append(f"[{inp}:v]fps={fps_salida},trim=start={y / fps_salida:.6f}:end={z / fps_salida:.6f},setpts=PTS-STARTPTS[sv{i}_{j}]")
                if hay_audio(c) and not mudo:
                    sa = max(0.0, a - a_off)
                    sb = min(clip_dur, max(sa + 0.01, b - a_off))
                    pad = max(0, int(round((a_off - a) * 1000))) if a_off > a else 0
                    pre = f"adelay={pad}|{pad}," if pad > 0 else ""
                    filtros.append(f"[{inp}:a]atrim=start={sa:.3f}:end={sb:.3f},asetpts=PTS-STARTPTS,{pre}apad=whole_dur={max(b - a, 0.01):.3f},atrim=duration={max(b - a, 0.01):.3f}[sa{i}_{j}]")
                else:
                    filtros.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={max(b - a, 0.01):.3f},asetpts=PTS-STARTPTS[sa{i}_{j}]")
            filtros.append("".join(f"[sv{i}_{j}][sa{i}_{j}]" for j in range(k)) + f"concat=n={k}:v=1:a=1[cv_raw{i}][ca_raw{i}]")
            v_chain = f"[cv_raw{i}]"
            a_chain = f"[ca_raw{i}]"
            if reversa:
                filtros.append(f"{v_chain}reverse[cv_rev{i}]")
                v_chain = f"[cv_rev{i}]"
                if hay_audio(c) and not mudo:
                    filtros.append(f"{a_chain}areverse[ca_rev{i}]")
                    a_chain = f"[ca_rev{i}]"
            if abs(vel - 1.0) > 0.01:
                filtros.append(f"{v_chain}setpts=PTS/{vel:.4f}[cv{i}]")
                if hay_audio(c) and not mudo:
                    at = ",".join(_atempo_chain(vel))
                    filtros.append(f"{a_chain}{at}[ca{i}]" if at else f"{a_chain}anull[ca{i}]")
                else:
                    filtros.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={max(d, 0.01):.3f},asetpts=PTS-STARTPTS[ca{i}]")
            else:
                filtros.append(f"{v_chain}null[cv{i}]")
                filtros.append(f"{a_chain}anull[ca{i}]")
        if oculto:
            cuadros = fijos
            filtros.append(f"color=c=black:s={ancho}x{alto}:d={max(dv, 0.01):.3f}:r={fps_salida},format=yuv420p[v{i}]")
        else:
            crop_f = ""
            if isinstance(crop_cfg, dict):
                cx = max(0.0, min(0.9, float(crop_cfg.get("x", 0) or 0)))
                cy = max(0.0, min(0.9, float(crop_cfg.get("y", 0) or 0)))
                cw = max(0.1, min(1.0 - cx, float(crop_cfg.get("w", 1) or 1)))
                ch = max(0.1, min(1.0 - cy, float(crop_cfg.get("h", 1) or 1)))
                if cx > 0.005 or cy > 0.005 or cw < 0.995 or ch < 0.995:
                    crop_f = f"crop=iw*{cw:.4f}:ih*{ch:.4f}:iw*{cx:.4f}:ih*{cy:.4f},"
            queda = f",tpad=stop_mode=clone:stop={pide - cuadros}" if pide > cuadros else ""
            filtros.append(f"[cv{i}]{crop_f}scale={ancho}:{alto}:force_original_aspect_ratio=increase,crop={ancho}:{alto},setsar=1,fps={fps_salida}{queda}[v_pre{i}]")
            # Color y filtros con soporte de keyframes por fotograma.
            br0 = max(-0.5, min(0.5, float(color_cfg.get("brillo", 0) or 0)))
            ct0 = max(0.5, min(2.0, float(color_cfg.get("contraste", 1) or 1)))
            sa0 = max(0.0, min(2.0, float(color_cfg.get("saturacion", 1) if color_cfg.get("saturacion") is not None else 1)))
            filtro_id = str(color_cfg.get("filtro") or "ninguno")
            inten0 = max(0.0, min(1.0, float(color_cfg.get("intensidad", 0.7 if filtro_id != "ninguno" else 0.0))))
            kf_eq = any(any(k.get(p) is not None for p in ("brillo", "contraste", "saturacion")) for k in kfs)
            kf_int = any(k.get("intensidad") is not None for k in kfs) and filtro_id != "ninguno"
            col_chain: list[str] = []
            if kf_eq:
                br_ex = _kf_expr(kfs, "brillo", br0)
                ct_ex = _kf_expr(kfs, "contraste", ct0)
                sa_ex = _kf_expr(kfs, "saturacion", sa0)
                col_chain.append(f"eq=brightness='{br_ex}':contrast='{ct_ex}':saturation='{sa_ex}':eval=frame")
            elif abs(br0) > 0.005 or abs(ct0 - 1.0) > 0.005 or abs(sa0 - 1.0) > 0.005:
                col_chain.append(f"eq=brightness={br0:.3f}:contrast={ct0:.3f}:saturation={sa0:.3f}")
            cur_v = f"v_pre{i}"
            if col_chain:
                filtros.append(f"[{cur_v}]{','.join(col_chain)}[v_eq{i}]")
                cur_v = f"v_eq{i}"
            if kf_int:
                fx_full = _filtro_visual(filtro_id, 1.0)
                if fx_full:
                    int_ex = _kf_expr(kfs, "intensidad", inten0).replace("(t-", "(T-").replace("lt(t,", "lt(T,")
                    filtros.append(f"[{cur_v}]split[v_o{i}][v_fi{i}]")
                    filtros.append(f"[v_fi{i}]{fx_full}[v_fx{i}]")
                    filtros.append(f"[v_o{i}][v_fx{i}]blend=all_expr='A*(1-({int_ex}))+B*({int_ex})'[v_base{i}]")
                else:
                    filtros.append(f"[{cur_v}]null[v_base{i}]")
            else:
                fx_s = _filtro_visual(filtro_id, inten0)
                if fx_s:
                    filtros.append(f"[{cur_v}]{fx_s}[v_base{i}]")
                else:
                    filtros.append(f"[{cur_v}]null[v_base{i}]")

            kf_tr = any(any(k.get(p) is not None for p in ("escala", "x", "y", "rotacion", "opacidad")) for k in kfs)
            if kf_tr:
                es_ex = _kf_expr(kfs, "escala", 1.0)
                x_ex = _kf_expr(kfs, "x", 0.0)
                y_ex = _kf_expr(kfs, "y", 0.0)
                rot_ex = _kf_expr(kfs, "rotacion", 0.0)
                op_ex = _kf_expr(kfs, "opacidad", 1.0)
                filtros.append(f"[v_base{i}]format=rgba,scale=w='max(2,trunc(iw*({es_ex})/2)*2)':h='max(2,trunc(ih*({es_ex})/2)*2)':eval=frame,rotate=a='({rot_ex})*PI/180':ow=rotw(iw):oh=roth(ih):c=none,colorchannelmixer=aa={op_ex}[v_ov{i}]")
                filtros.append(f"color=c=black:s={ancho}x{alto}:d={max(dv, 0.01):.3f}:r={fps_salida},format=rgba[bg{i}]")
                filtros.append(f"[bg{i}][v_ov{i}]overlay=x='(W-w)/2+({x_ex})*W':y='(H-h)/2+({y_ex})*H':shortest=1,format=yuv420p[v{i}]")
            else:
                filtros.append(f"[v_base{i}]format=yuv420p[v{i}]")
        d = duras[i]
        if hay_audio(c) and not mudo:
            cad = [f"[ca{i}]{LIMPIAR}"] if limpiar_audio else [f"[ca{i}]anull"]
            if abs(vol - 1.0) > 0.001:
                cad.append(f"volume={vol:.3f}")
            if fade_in > 0.01:
                cad.append(f"afade=t=in:st=0:d={fade_in:.3f}")
            fo = fade_out if fade_out > 0.01 else 0.06
            cad.append(f"afade=t=out:st={max(d - fo, 0):.3f}:d={fo:.3f}")
            cad.append("aresample=48000,aformat=channel_layouts=stereo")
            filtros.append(",".join(cad) + f"[a{i}]")
        else:
            filtros.append(f"[ca{i}]aresample=48000,aformat=channel_layouts=stereo[a{i}]")
    if bordes is None:
        filtros.append("".join(f"[v{i}][a{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[v][a]")
        mapas = ["[v]", "[a]"]
    else:
        cv, ca, acc = "v0", "a0", duras[0]
        for i in range(1, n):
            tipo, t = bordes[i - 1]
            off = acc - t
            filtros.append(f"[{cv}][v{i}]xfade=transition={tipo}:duration={t:.3f}:offset={arranque[i] / fps_salida:.6f}[xv{i}]")
            filtros.append(f"[{ca}][a{i}]acrossfade=d={t:.3f}[xa{i}]")
            cv, ca, acc = f"xv{i}", f"xa{i}", off + duras[i]
        mapas = [f"[{cv}]", f"[{ca}]"]
    if extras:
        total = acc if bordes is not None else sum(duras)
        base_a = mapas[1]
        mezcla = [base_a]
        rangos_duck = [r for r in (voz_rangos or []) if r[1] > r[0] + 0.05]
        for j, ex in enumerate(extras):
            inp = len(unicos) + j
            ini = max(0.0, float(ex.get("inicio", 0) or 0))
            fin = float(ex.get("fin") or 0)
            d_ex = max(0.01, (fin - ini) if fin > ini else max(0.01, total - float(ex.get("en", 0) or 0)))
            en = max(0.0, float(ex.get("en", 0) or 0))
            vol = max(0.0, min(2.0, float(ex.get("volumen", 1.0))))
            f_in = max(0.0, min(float(ex.get("fadeIn", 0) or 0), d_ex * 0.9))
            f_out = max(0.0, min(float(ex.get("fadeOut", 0) or 0), d_ex * 0.9))
            duck = max(0.0, min(0.95, float(ex.get("ducking", 0) or 0)))
            cad_ex = [f"[{inp}:a]atrim=start={ini:.3f}:end={ini + d_ex:.3f}", "asetpts=PTS-STARTPTS"]
            if f_in > 0.01:
                cad_ex.append(f"afade=t=in:st=0:d={f_in:.3f}")
            if f_out > 0.01:
                cad_ex.append(f"afade=t=out:st={max(d_ex - f_out, 0):.3f}:d={f_out:.3f}")
            delay = int(round(en * 1000))
            if delay > 0:
                cad_ex.append(f"adelay={delay}|{delay}")
            if duck > 0.01 and rangos_duck:
                cond = "+".join(f"between(t,{a0:.3f},{b0:.3f})" for a0, b0 in rangos_duck)
                vol_duck = vol * (1.0 - duck)
                cad_ex.append(f"volume='if({cond},{vol_duck:.3f},{vol:.3f})':eval=frame")
            elif abs(vol - 1.0) > 0.001:
                cad_ex.append(f"volume={vol:.3f}")
            cad_ex.append("aresample=48000,aformat=channel_layouts=stereo")
            filtros.append(",".join(cad_ex) + f"[ex{j}]")
            mezcla.append(f"[ex{j}]")
        filtros.append("".join(mezcla) + f"amix=inputs={len(mezcla)}:duration=first:dropout_transition=0:normalize=0,aresample=48000,aformat=channel_layouts=stereo[am]")
        mapas = [mapas[0], "[am]"]
    return entradas, ";".join(filtros), mapas[0], mapas[1]


def montar_y_codificar(montaje: tuple[list[str], str, str, str], capa: Path | None, filtro: list[str], codificar: list[str],
                       video: Path, audio: Path, largo: float, cwd: Path) -> None:
    """El video se codifica una sola vez (Spec 21.C). Un FFmpeg hace el montaje y pasa los cuadros sin pérdida (Ut Video
    en Matroska) por una tubería a otro, que pone encima la capa de subtítulos (`capa`, o el `filtro` ASS) y codifica
    con `codificar` a `video`, sin audio; el audio del montaje queda en `audio` (WAV) para el master. Antes el montaje
    iba a `crudo.mkv` con libx264 (CRF 16) y se volvía a codificar. Por Matroska, como antes: su base de tiempo de
    1/1000 decide qué cuadro de la capa cae en cada cuadro del video (el desfase T2 de la auditoría 22.A), y sin ella
    el MP4 cambiaría. Los dos van a la vez: el segundo marca el avance."""
    entradas, grafo, mv, ma = montaje
    base = ["ffmpeg", "-nostdin", "-y", "-v", "error"]
    montar = subprocess.Popen([*base, *entradas, "-filter_complex", grafo,
                               "-map", mv, "-pix_fmt", "yuv420p", "-c:v", "utvideo", "-f", "matroska", "pipe:1",
                               "-map", ma, "-c:a", "pcm_s16le", str(audio)], stdout=subprocess.PIPE)
    assert montar.stdout is not None
    capa_in = ["-i", str(capa)] if capa else []
    # La capa dura 0,2 s más que el video: `shortest` acaba con el video. Sin él, `overlay` repetía el último cuadro del
    # video bajo la capa hasta que ella acababa.
    imagen = ["-filter_complex", "[0:v][1:v]overlay=0:0:shortest=1[vout]", "-map", "[vout]"] if capa else ["-map", "0:v", *filtro]
    try:
        ffmpeg_progreso("-f", "matroska", "-i", "pipe:0", *capa_in, *imagen, *codificar, "-an", str(video),
                        total_dur=largo, pct_ini=30, pct_fin=92, etapa="Componiendo y codificando video", cwd=cwd,
                        stdin=montar.stdout)
    except BaseException:
        montar.kill()
        raise
    finally:
        montar.stdout.close()
        montar.wait()
    if montar.returncode != 0:
        raise subprocess.CalledProcessError(montar.returncode, "ffmpeg (montaje)")


def tiempo(s: float) -> str:
    cs = round(s * 100)
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def bloques(segmentos: list[dict]) -> list[tuple[float, float, str]]:
    """Cada segmento, en bloques de hasta PALABRAS palabras; su tiempo se reparte por lo largo de cada bloque."""
    salida = []
    for s in segmentos:
        palabras = s["text"].split()
        if not palabras:
            continue
        grupos = [palabras[i : i + PALABRAS] for i in range(0, len(palabras), PALABRAS)]
        largo = sum(len(" ".join(g)) for g in grupos)
        t = s["start"]
        for g in grupos:
            fin = t + (s["end"] - s["start"]) * len(" ".join(g)) / largo
            salida.append((t, fin, " ".join(g)))
            t = fin
    return salida


def _r2(x: float) -> float:
    """Math.round de JS (mitad hacia arriba) a 2 decimales, como repartirPalabras/segmentarSubtitulos."""
    return math.floor(x * 100 + 0.5) / 100


def subs_de_segmentos(segmentos: list[dict]) -> list[dict]:
    """Lo mismo que `segmentarSubtitulos` + `repartirPalabras` de shared/recortes.ts: subtítulos de hasta 3 palabras
    con sus tiempos y palabras proporcionales. Es lo que la vista previa auto-carga cuando recortes.json no tiene
    `subtitulos`, así el export dibuja exactamente lo mismo."""
    out: list[dict] = []
    for s in segmentos:
        texto = str(s.get("text") or "").strip()
        ini = float(s.get("start") or 0)
        fin = float(s.get("end") or 0)
        if fin <= ini or not texto:
            continue
        palabras = texto.split()
        if not palabras:
            continue
        grupos = [palabras[i : i + 3] for i in range(0, len(palabras), 3)]
        total_chars = max(1, sum(len(" ".join(g)) for g in grupos))
        t = max(0.0, ini)
        span = max(0.1, fin - t)
        for idx, g in enumerate(grupos):
            txt = " ".join(g)
            share = max(0.1, fin - t) if idx == len(grupos) - 1 else max(0.1, span * len(txt) / total_chars)
            i2 = _r2(t)
            f2 = _r2(max(i2 + 0.1, t + share))
            t = f2
            parts = txt.split()
            dur = max(0.1, f2 - i2)
            tc = max(1, sum(len(p) for p in parts))
            tt = i2
            ws = []
            for k, p in enumerate(parts):
                sh = (f2 - tt) if k == len(parts) - 1 else dur * len(p) / tc
                s_w = _r2(tt)
                e_w = max(s_w + 0.05, _r2(tt + sh))
                ws.append({"t": p, "s": s_w, "e": e_w})
                tt += sh
            out.append({"id": f"tr-{len(out) + 1}", "inicio": i2, "fin": f2, "texto": txt, "palabras": ws})
            if len(out) >= 200:
                return out[:200]
    return out[:200]


def _hex_to_ass(h: str, default: str = "&H00FFFFFF&") -> str:
    s = (h or "").strip().lstrip("#")
    if len(s) != 6 or not all(c in "0123456789abcdefABCDEF" for c in s):
        return default
    r, g, b = s[0:2], s[2:4], s[4:6]
    return f"&H00{b.upper()}{g.upper()}{r.upper()}&"


def _rect_redondeado(w: float, h: float, r: float) -> str:
    """Comandos de dibujo ASS (`\\p1`) de un rectángulo de w×h con esquina redondeada r, con origen en (0,0).
    libass dibuja el bounding box del dibujo centrado en `\\pos` (con `\\an5`), así que basta `\\pos` al centro."""
    r = min(r, w / 2, h / 2)
    k = 0.5523 * r  # aproximación de la circunferencia con Bézier cúbica
    x0, x1, y0, y1 = 0.0, w, 0.0, h
    return (
        f"m {x0 + r:.1f} {y0:.1f} l {x1 - r:.1f} {y0:.1f} "
        f"b {x1 - r + k:.1f} {y0:.1f} {x1:.1f} {y0 + r - k:.1f} {x1:.1f} {y0 + r:.1f} "
        f"l {x1:.1f} {y1 - r:.1f} "
        f"b {x1:.1f} {y1 - r + k:.1f} {x1 - r + k:.1f} {y1:.1f} {x1 - r:.1f} {y1:.1f} "
        f"l {x0 + r:.1f} {y1:.1f} "
        f"b {x0 + r - k:.1f} {y1:.1f} {x0:.1f} {y1 - r + k:.1f} {x0:.1f} {y1 - r:.1f} "
        f"l {x0:.1f} {y0 + r:.1f} "
        f"b {x0:.1f} {y0 + r - k:.1f} {x0 + r - k:.1f} {y0:.1f} {x0 + r:.1f} {y0:.1f}"
    )


def ass(bloques_: list[tuple[float, float, str]], ancho: int, alto: int, sub_estilo: dict | None = None, textos: list[dict] | None = None, subs_palabras: list[dict] | None = None) -> str:
    """Blanco con contorno negro y palabra destacada o karaoke palabra-por-palabra, más overlays de texto."""
    est = sub_estilo or {}
    plantilla = str(est.get("plantilla") or "clasico")
    base_letra = round(ancho * 0.075) if alto > ancho else round(alto * 0.085)
    letra = int(est.get("tamano") or base_letra)
    pos_y = float(est.get("posicionY") or 0.76)  # mismo omisión que la previa (.monitor-sub usa 0.76)
    margen = max(24, round(alto * (1.0 - pos_y)))
    margen_x = max(24, round(ancho * 0.06))  # la previa deja 6% a cada lado (.monitor-sub left/right: 6%)
    color_pri = _hex_to_ass(str(est.get("color") or "#ffffff"), "&H00FFFFFF&")
    color_acc = _hex_to_ass(str(est.get("acento") or "#ffe600"), "&H0000FFFF&")
    # La vista previa usa Inter (la fuente de la app) con peso ~850: el export quema la misma familia y el peso de
    # cada estilo (minimal/tiktok ~700, Hormozi 900) para que se vea igual — antes era Arial Black y no se parecía.
    fuente_sub = {
        "minimal": "Inter Bold",
        "tiktok": "Inter Bold",
        "karaoke": "Inter Black",
    }.get(plantilla, "Inter ExtraBold")
    # Si el usuario eligió tipografía para los subtítulos (como en la vista previa), manda sobre el peso del estilo.
    fuente_sub = FAMILIA_FUENTE.get(str(est.get("fuente") or ""), fuente_sub)
    espaciado = 1 if plantilla == "tiktok" else 0
    scale_xy = 104 if plantilla == "karaoke" else 100
    outline_col = color_acc if plantilla == "neon" else ("&HDD111114" if plantilla == "tiktok" else "&H00000000")
    border_style = 3 if plantilla in ("caja", "tiktok") else 1
    if plantilla == "minimal":
        borde = 0
    elif plantilla == "neon":
        borde = max(3, round(letra * 0.09))
    elif plantilla in ("impacto", "karaoke", "caja"):
        borde = round(letra * 0.14)
    elif plantilla == "tiktok":
        borde = round(letra * 0.16)
    elif plantilla == "contorno":
        borde = round(letra * 0.18)
    else:
        borde = round(letra * 0.12)
    if plantilla == "contorno":
        sombra = round(letra * 0.16)
        back_col = "&HFF000000&"
    elif plantilla in ("caja", "tiktok", "neon"):
        sombra = 0
        back_col = "&HDD111114&" if plantilla == "tiktok" else ("&H00000000&" if plantilla == "neon" else "&HAA000000&")
    else:
        sombra = round(letra * 0.08) if plantilla in ("impacto", "karaoke") else round(letra * 0.06)
        back_col = "&HC0000000&" if plantilla == "karaoke" else "&H64000000&"
    pri_ass = color_acc if plantilla == "karaoke" else color_pri
    sec_ass = color_pri if plantilla == "karaoke" else color_acc
    pref_ass = "{\\blur4}" if plantilla == "neon" else ""
    # Medidor con el MISMO TTF que se quema (assets/fonts de video-base): así el salto de línea y la posición de la
    # palabra activa son los del navegador de la vista previa, no una aproximación. Sin PIL/fuente se cae al \kf.
    medidor = None
    if subs_palabras is not None:
        try:
            from PIL import ImageFont
            _ttf = {
                "Inter ExtraBold": "Inter-ExtraBold.ttf",
                "Inter Bold": "Inter-Bold.ttf",
                "Inter Black": "Inter-Black.ttf",
                "Anton": "Anton-Regular.ttf",
                "Archivo Black": "ArchivoBlack-Regular.ttf",
                "Bebas Neue": "BebasNeue-Regular.ttf",
                "Varela Round": "VarelaRound-Regular.ttf",
                "Courier Prime": "CourierPrime-Bold.ttf",
                "Figtree": "Figtree-Bold.ttf",
                "JetBrains Mono": "JetBrainsMono-Bold.ttf",
                "Permanent Marker": "PermanentMarker-Regular.ttf",
                "Lilita One": "LilitaOne-Regular.ttf",
                "Silkscreen": "Silkscreen-Regular.ttf",
                "Newsreader": "Newsreader-Bold.ttf",
                "Playfair Display": "PlayfairDisplay-Bold.ttf",
                "Arimo": "Arimo-Bold.ttf",
                "Bodoni Moda": "BodoniModa-Bold.ttf",
                "Caveat": "Caveat-Bold.ttf",
                "Archivo": "Archivo-Bold.ttf",
            }.get(fuente_sub, "Inter-ExtraBold.ttf")
            _f = SKILL / "assets" / "fonts" / _ttf
            if _f.exists():
                _fm = ImageFont.truetype(str(_f), letra)
                medidor = lambda t, _fm=_fm: _fm.getlength(t)
        except Exception:
            medidor = None
    # Hormozi (plantilla "karaoke"): la vista previa pinta la palabra que suena con una caja de color REDONDEADA
    # (border-radius) y texto oscuro. ASS no tiene border-radius, pero sí dibujo vectorial: la caja se dibuja como
    # un rectángulo con curvas Bézier (estilo CajaKaraoke, relleno = acento) y la palabra va encima en Hormozi
    # (texto oscuro, sin caja). Antes era BorderStyle=3, una caja cuadrada que no es la de la previa.
    style_hormozi = ""
    if plantilla == "karaoke":
        style_hormozi = (
            f"Style: CajaKaraoke,{fuente_sub},{letra},{color_acc},{color_acc},&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1\n"
            f"Style: Hormozi,{fuente_sub},{letra},&H00141414&,&H00141414&,&H00000000,&H00000000,1,0,0,0,{scale_xy},{scale_xy},0,0,1,0,0,5,0,0,0,1\n"
        )
    # Palabra: la voz del estilo Base sin caja (BorderStyle=1), centrada en \pos — la palabra activa en color de
    # acento que la previa muestra durante su tiempo. En caja/tiktok el fondo ya lo pone la línea base.
    style_palabra = ""
    if medidor is not None and plantilla != "karaoke":
        style_palabra = (
            f"Style: Palabra,{fuente_sub},{letra},{color_acc},{color_acc},{outline_col},{back_col},1,0,0,0,{scale_xy},{scale_xy},{espaciado},0,1,"
            f"{0 if plantilla in ('caja', 'tiktok') else borde},{0 if plantilla in ('caja', 'tiktok', 'neon') else sombra},5,0,0,0,1\n"
        )
    cabeza = (
        "[Script Info]\nScriptType: v4.00+\n"
        f"PlayResX: {ancho}\nPlayResY: {alto}\nWrapStyle: 0\n\n"
        "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Base,{fuente_sub},{letra},{pri_ass},{sec_ass},{outline_col},{back_col},1,0,0,0,{scale_xy},{scale_xy},{espaciado},0,{border_style},{borde},{sombra},2,{margen_x},{margen_x},{margen},1\n"
        f"Style: Overlay,Inter ExtraBold,{round(letra * 0.9)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,{round(letra * 0.1)},0,5,30,30,30,1\n"
        f"{style_hormozi}{style_palabra}"
        "\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )
    a_caja = (lambda s: s) if plantilla in ("minimal", "tiktok") else str.upper
    # La vista previa centra el subtítulo en `posicionY` del alto (no por el borde): cada diálogo lleva \an5\pos al
    # centro exacto, igual que el monitor. `margen` queda solo para estilos que no lo usan.
    pos_sub = f"{{\\an5\\pos({ancho // 2},{round(pos_y * alto)})}}"
    lineas = []
    if subs_palabras is not None:
        # Con la fuente medida se reparten las líneas como el navegador de la previa (salto por palabras dentro del
        # 88% útil) y se emite una diálogo por línea visual: la base en color normal y, encima, la palabra activa en
        # acento (caja en Hormozi). Sin medidor se cae al \kf con secondary=normal/primary=acento.
        esp_w = medidor(" ") if medidor else letra * 0.3
        usable = max(120.0, ancho - 2 * margen_x)
        line_h = letra * 1.2  # line-height 1.2 de .monitor-sub
        cy = pos_y * alto
        for sb in subs_palabras:
            ini = float(sb.get("inicio", 0) or 0)
            fin = float(sb.get("fin", 0) or 0)
            if fin <= ini:
                continue
            items = []
            for w in (sb.get("palabras") or []):
                wt = a_caja(re.sub(r"[{}\\]", "", str(w.get("t") or "")))
                if wt:
                    items.append((wt, float(w.get("s", 0) or 0), float(w.get("e", 0) or 0)))
            if not items:
                txt = a_caja(re.sub(r"[{}\\]", "", str(sb.get("texto") or "")))
                if txt:
                    lineas.append(f"Dialogue: 0,{tiempo(ini)},{tiempo(fin)},Base,,0,0,0,,{pos_sub}{pref_ass}{{\\c{color_pri}}}{txt}")
                continue
            if medidor is None:
                partes = []
                for wt, s, e in items:
                    dur_cs = max(5, int(round((e - s) * 100)))
                    partes.append(f"{{\\kf{dur_cs}}}{wt}")
                lineas.append(
                    f"Dialogue: 0,{tiempo(ini)},{tiempo(fin)},Base,,0,0,0,,{pos_sub}{pref_ass}"
                    f"{{\\1c{color_acc}\\2c{color_pri}}}{' '.join(partes)}"
                )
                continue
            vis: list[list[tuple[str, float, float, float]]] = []
            cur: list[tuple[str, float, float, float]] = []
            cur_w = 0.0
            for wt, s, e in items:
                wpx = medidor(wt)
                if cur and cur_w + esp_w + wpx > usable:
                    vis.append(cur)
                    cur, cur_w = [(wt, s, e, wpx)], wpx
                else:
                    cur.append((wt, s, e, wpx))
                    cur_w = cur_w + esp_w + wpx if len(cur) > 1 else wpx
            if cur:
                vis.append(cur)
            n_lin = len(vis)
            esc_x = scale_xy / 100
            for li, lw in enumerate(vis):
                total = sum(x[3] for x in lw) + esp_w * (len(lw) - 1)
                ly = round(cy + (li - (n_lin - 1) / 2) * line_h)
                # La previa cambia el ESTILO de la palabra activa (acento o caja Hormozi), no la pinta encima:
                # la base debe esconderla mientras suena o se ve doble texto. Se emite la línea base por tramos
                # de tiempo — en cada uno, la palabra activa va con alfa total (ocupa su sitio pero no se ve) y
                # el overlay de la capa 1 dibuja su versión de acento encima.
                tramos_t = [(max(s, ini), min(e, fin)) for _, s, e, _ in lw]
                cortes = sorted({ini, fin} | {t for par in tramos_t for t in par if ini < t < fin})
                if plantilla in ("caja", "tiktok"):
                    # BorderStyle=3: el fondo de la línea ES el outline del estilo — esconderlo con \3a rompería
                    # la caja. La previa mantiene el fondo y solo pinta la palabra en acento: se esconde solo el
                    # texto (\1a) y el overlay Palabra dibuja la palabra acentuada encima del fondo intacto.
                    oculta = "{\\1a&HFF&}"
                    visible = "{\\1a&H00&}"
                else:
                    oculta = "{\\1a&HFF&\\3a&HFF&\\4a&HFF&}"
                    visible = "{\\1a&H00&\\3a&H00&\\4a&H00&}"
                grupos: list[list] = []
                for a, b in zip(cortes, cortes[1:]):
                    if b - a < 0.001:
                        continue
                    medio = (a + b) / 2
                    act = next((k for k, (s2, e2) in enumerate(tramos_t) if s2 <= medio <= e2), -1)
                    if grupos and grupos[-1][2] == act:
                        grupos[-1][1] = b
                    else:
                        grupos.append([a, b, act])
                for a, b, act in grupos:
                    partes = [oculta + wt + visible if k == act else wt for k, (wt, *_r) in enumerate(lw)]
                    lineas.append(
                        f"Dialogue: 0,{tiempo(a)},{tiempo(b)},Base,,0,0,0,,"
                        f"{{\\an5\\pos({ancho // 2},{ly})}}{pref_ass}{{\\c{color_pri}}}{' '.join(partes)}"
                    )
                x0 = ancho / 2 - total * esc_x / 2
                acum = 0.0
                for k, (wt, s, e, wpx) in enumerate(lw):
                    paso = wpx + (esp_w if k < len(lw) - 1 else 0.0)
                    s2, e2 = max(s, ini), min(e, fin)
                    if e2 > s2:
                        word_cx = x0 + (acum + wpx / 2) * esc_x
                        if plantilla == "karaoke":
                            # La previa agranda la palabra un 6% y le pone una caja de acento con esquinas
                            # redondeadas (padding ~5px de pantalla, radio ~5px): la caja se dibuja vectorial
                            # centrada en la palabra y el texto oscuro va encima, igual que el span de la previa.
                            bw = wpx * esc_x * 1.06 + letra * 0.36
                            bh = letra * esc_x * 1.30
                            lineas.append(
                                f"Dialogue: 1,{tiempo(s2)},{tiempo(e2)},CajaKaraoke,,0,0,0,,"
                                f"{{\\pos({round(word_cx)},{ly})\\p1}}{_rect_redondeado(bw, bh, letra * 0.20)}{{\\p0}}"
                            )
                            lineas.append(
                                f"Dialogue: 1,{tiempo(s2)},{tiempo(e2)},Hormozi,,0,0,0,,"
                                f"{{\\pos({round(word_cx)},{ly})\\fscx102\\fscy102}}{wt}"
                            )
                        else:
                            blur = "\\blur4" if plantilla == "neon" else ""
                            lineas.append(
                                f"Dialogue: 1,{tiempo(s2)},{tiempo(e2)},Palabra,,0,0,0,,"
                                f"{{\\pos({round(word_cx)},{ly}){blur}}}{wt}"
                            )
                    acum += paso
    else:
        for ini, fin, texto in bloques_:
            palabras = a_caja(re.sub(r"[{}\\]", "", texto)).split()
            if not palabras:
                continue
            larga = max(range(len(palabras)), key=lambda i: len(re.sub(r"\W", "", palabras[i])))
            palabras[larga] = f"{{\\c{color_acc}}}" + palabras[larga] + f"{{\\c{color_pri}}}"
            base_c = f"{{\\c{color_pri}}}" if plantilla == "karaoke" else ""
            lineas.append(f"Dialogue: 0,{tiempo(ini)},{tiempo(fin)},Base,,0,0,0,,{pos_sub}{pref_ass}{base_c}{' '.join(palabras)}")
    for ov in (textos or []):
        t0 = max(0.0, float(ov.get("desde", 0) or 0))
        t1 = max(t0 + 0.1, float(ov.get("hasta", t0 + 2) or (t0 + 2)))
        txt = re.sub(r"[{}\\]", "", str(ov.get("texto") or "")).replace("\n", "\\N")
        if not txt.strip():
            continue
        px = round(float(ov.get("x", 0.5) or 0.5) * ancho)
        py = round(float(ov.get("y", 0.22) or 0.22) * alto)
        esc = round(float(ov.get("escala", 1.0) or 1.0) * 100)
        col = _hex_to_ass(str(ov.get("color") or "#ffffff"), "&H00FFFFFF&")
        anim = str(ov.get("animacion") or "pop")
        # Misma lista que FUENTES_TEXTO en shared/recortes.ts: el id viaja en recortes.json y aquí se traduce
        # al nombre de familia con que fontconfig registra cada TTF de assets/fonts.
        familia = FAMILIA_FUENTE.get(str(ov.get("fuente") or ""), "Inter ExtraBold")
        tags = f"\\pos({px},{py})\\an5\\fscx{esc}\\fscy{esc}\\fn{familia}\\c{col}"
        if anim == "fade":
            tags += "\\fad(220,220)"
        elif anim == "pop":
            tags += f"\\fscx{round(esc * 0.7)}\\fscy{round(esc * 0.7)}\\t(0,160,\\fscx{esc}\\fscy{esc})\\fad(120,120)"
        elif anim == "slide":
            tags += f"\\move({px},{py + 40},{px},{py},0,220)\\fad(120,120)"
        if ov.get("plantilla") == "pill" or ov.get("fondo"):
            bg = _hex_to_ass(str(ov.get("fondo") or "#0b0e11"), "&H000B0E11&")
            tags += f"\\3c{bg}\\bord{round(letra * 0.28)}\\shad0"
        elif ov.get("plantilla") == "minimal":
            tags += "\\bord0\\shad0"
        lineas.append(f"Dialogue: 1,{tiempo(t0)},{tiempo(t1)},Overlay,,0,0,0,,{{{tags}}}{txt}")
    return cabeza + "\n".join(lineas) + "\n"


def _reemplazar_seguro(tmp: Path, destino: Path) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    for i in range(6):
        try:
            os.replace(tmp, destino)
            return
        except PermissionError:
            if i == 5:
                break
            time.sleep(0.25)
    shutil.copy2(tmp, destino)
    tmp.unlink(missing_ok=True)


# El export entero se reutiliza si no cambió nada de lo que define el MP4 (Spec 21.C). La clave es un hash de los
# argumentos (el preset de exportación, el formato, la salida), cada clip, `recortes.json` y los audios que nombra, las
# voces, guiones y portadas del proyecto, el código de los scripts de video-base y de los procesos de Hermit (Whisper),
# las fuentes, el encoder de hardware medido y la clave del código de la capa de subtítulos (`overlays/clave.mjs`, la de
# la Spec 21.B, con props vacías: las props salen de lo demás). Va en `revision/exportar.clave` con el tamaño y la fecha
# del MP4 que dejó: se borra antes de exportar y se escribe solo si el export acabó bien.
REGISTRO = "exportar.clave"
# Lo que pesa menos que esto entra por su contenido (un guardado que no cambia nada no cuenta); lo más grande (clips,
# audios, imágenes), por tamaño y fecha, sin leerlo.
POR_CONTENIDO = 1 << 20


def _huella(ruta: Path) -> str:
    try:
        st = ruta.stat()
    except OSError:
        return "-"
    if not ruta.is_file():
        return "-"
    if st.st_size < POR_CONTENIDO:
        return hashlib.sha256(ruta.read_bytes()).hexdigest()
    return f"{st.st_size}:{st.st_mtime_ns}"


def _huellas(carpeta: Path) -> list[tuple[str, str]]:
    """Cada archivo de `carpeta` (con subcarpetas, sin cachés de Python ni dependencias), con su huella."""
    if not carpeta.is_dir():
        return []
    return [(f.relative_to(carpeta).as_posix(), _huella(f)) for f in sorted(carpeta.rglob("*"))
            if f.is_file() and not {"__pycache__", "node_modules"} & set(f.relative_to(carpeta).parts)]


def _clave_capa(overlays: Path) -> str:
    """La clave del código de la capa de subtítulos y textos (`claveOverlays` de la Spec 21.B con props vacías): cambia
    con su código, sus fuentes y la versión de Remotion."""
    js = "const [, url, raiz] = process.argv; const { claveOverlays } = await import(url); console.log(claveOverlays({}, raiz))"
    try:
        r = subprocess.run(["node", "--input-type=module", "-e", js, (overlays / "clave.mjs").as_uri(), str(overlays)],
                           capture_output=True, text=True, timeout=60)
        return r.stdout.strip() if r.returncode == 0 else "-"
    except (OSError, subprocess.TimeoutExpired):
        return "-"


def clave_exportar(argv: list[str], proyecto: Path, clips: list[Path], encoder: str, procesos: Path,
                   overlays: Path = SKILL / "overlays", scripts: Path = BASE) -> str:
    """La clave de todo lo que define el MP4 de este export (ver REGISTRO). `argv` sin el programa."""
    h = hashlib.sha256()

    def parte(nombre: str, valor) -> None:
        datos = json.dumps(valor, ensure_ascii=False).encode("utf-8")
        h.update(f"{nombre}\0{len(datos)}\0".encode("utf-8"))
        h.update(datos)

    parte("args", [a for a in argv if a != "--sin-cache"])
    parte("clips", [(str(c), _huella(c)) for c in clips])
    recortes = proyecto / "recortes.json"
    parte("recortes", _huella(recortes))
    try:
        audios = json.loads(recortes.read_text(encoding="utf-8")).get("audios") or []
    except Exception:
        audios = []
    srcs = [a["src"] for a in audios if isinstance(a, dict) and isinstance(a.get("src"), str)]
    parte("audios", [(s, _huella(proyecto / s)) for s in srcs])
    for carpeta in ("voces", "dialogos", "portada"):
        parte(carpeta, _huellas(proyecto / carpeta))
    parte("portadas", [(p, _huella(proyecto / p)) for p in ("portada.png", "public/portada.png")])
    parte("scripts", _huellas(scripts))
    parte("fuentes", _huellas(SKILL / "assets" / "fonts"))
    parte("procesos", _huellas(procesos))
    parte("encoder", encoder)
    parte("capa", _clave_capa(overlays))
    return h.hexdigest()


def _sigue(registro: Path, clave: str, final: Path) -> bool:
    """Si el MP4 de la última vez es el de esta clave: el registro lo dice y el archivo no cambió desde entonces."""
    try:
        r = json.loads(registro.read_text(encoding="utf-8"))
        st = final.stat()
    except (OSError, ValueError):
        return False
    return (r.get("clave") == clave and r.get("salida") == str(final)
            and r.get("tamano") == st.st_size and r.get("mtime_ns") == st.st_mtime_ns)


def _apuntar(registro: Path, clave: str, final: Path) -> None:
    st = final.stat()
    tmp = registro.with_name(registro.name + ".tmp")
    tmp.write_text(json.dumps({"clave": clave, "salida": str(final), "tamano": st.st_size, "mtime_ns": st.st_mtime_ns}),
                   encoding="utf-8")
    os.replace(tmp, registro)


def main() -> None:
    reloj = time.perf_counter()
    # `--hasta NN=s`: dónde acaba ese clip, en vez de su corte (lo que suena o pasa tras la última palabra).
    hasta = {}
    for i, a in enumerate(sys.argv):
        if a == "--hasta" and i + 1 < len(sys.argv):
            n, s = sys.argv[i + 1].split("=")
            hasta[f"esc-{int(n):02d}"] = float(s)
    banderas_con_valor = {"--hasta", "--estilo", "--en", "--formato", "--duracion", "--resolucion", "--fps", "--bitrate", "--codec", "--audiobitrate", "--fuentes", "--salida"}
    ignorar_indices: set[int] = set()
    for i, a in enumerate(sys.argv[1:], start=1):
        if a in banderas_con_valor and i + 1 < len(sys.argv):
            ignorar_indices.add(i + 1)
    args = [a for i, a in enumerate(sys.argv[1:], start=1) if not a.startswith("--") and i not in ignorar_indices]
    if not args:
        sys.exit(__doc__)
    if "--estilo" not in sys.argv[:-1]:
        sys.exit("Falta --estilo <nombre>: lo pone la skill que lo llama.")
    estilo = sys.argv[sys.argv.index("--estilo") + 1]
    nombre = args[0]
    es_post = "--post" in sys.argv
    fuentes_arg = sys.argv[sys.argv.index("--fuentes") + 1] if "--fuentes" in sys.argv[:-1] else ""
    salida_arg = sys.argv[sys.argv.index("--salida") + 1] if "--salida" in sys.argv[:-1] else ""
    formato = sys.argv[sys.argv.index("--formato") + 1] if "--formato" in sys.argv else "vertical"
    if formato not in FORMATOS:
        sys.exit('--formato es "vertical", "horizontal" o "cuadrado".')
    exportar_cfg: dict = {}
    _emitir_progreso(5, "Leyendo clips" if es_post else "Leyendo clips y transcripción")
    ancho, alto = FORMATOS[formato]
    clip_ids_inicial: list[str] = []
    if fuentes_arg:
        lista_f = json.loads(Path(fuentes_arg).read_text(encoding="utf-8"))
        clips = []
        for item in lista_f:
            ruta_f = Path(str(item["ruta"]))
            if not ruta_f.is_absolute():
                ruta_f = (PROYECTO / ruta_f).resolve()
            if not ruta_f.exists():
                sys.exit(f"No existe la fuente de video: {ruta_f}")
            clips.append(ruta_f)
            clip_ids_inicial.append(str(item["id"]))
        if not clips:
            sys.exit("Lista de fuentes vacía.")
    else:
        clips = sorted((PROYECTO / "clips").glob("esc-*.mp4"))
        if not clips:
            sys.exit("No hay clips en clips/esc-*.mp4.")
        clip_ids_inicial = [c.stem for c in clips]
    revision = PROYECTO / "revision"
    revision.mkdir(exist_ok=True)
    (PROYECTO / "out").mkdir(exist_ok=True)
    # El Python de Hermit y Whisper, y el encoder de video, de video-base.
    from hermit import PROCESOS, cobertura, encoder_abre, encoder_medido, encoder_software, encoder_video, transcribir

    final = Path(salida_arg).resolve() if salida_arg else (PROYECTO / "out" / f"{estilo}-{nombre}.mp4")
    final_tmp = final.with_name(f"_{final.name}")
    registro = revision / REGISTRO
    clave = clave_exportar(sys.argv[1:], PROYECTO, clips, encoder_medido(), PROCESOS)
    if "--sin-cache" not in sys.argv and _sigue(registro, clave, final):
        _etapa("Sin cambios", reloj)
        _emitir_progreso(100, "Completado")
        print(f"Nada cambió desde el último export: se reutiliza {final}")
        print(f"Listo: {final}")
        return
    registro.unlink(missing_ok=True)
    reloj = _etapa("Leer clips", reloj)
    if es_post:
        tts = {}
        voz = [[] for _ in clips]
        cortes = []
        for i, c in enumerate(clips):
            _emitir_progreso(5 + int(i / max(1, len(clips)) * 9), f"Midiendo clips {i + 1}/{len(clips)}")
            cortes.append(duracion(c))
        reloj = _etapa("Medir clips", reloj)
    else:
        # Las escenas con `voces/esc-NN.json` suenan con TTS por personaje (voz_tts.py, de video-base): su audio y sus
        # subtítulos salen del guion, no de lo que oiga Whisper en el clip. Se preparan antes de transcribir para no
        # gastar Whisper en ellas.
        from voz_tts import preparar as preparar_tts
        tts = preparar_tts(PROYECTO, clips, revision)
        reloj = _etapa("Voces TTS", reloj)

        # Clip por clip: de todo junto, Whisper puede dar un solo segmento largo y los subtítulos caerían donde no se habla.
        # Con lo que oye en cada uno se corta su final muerto (`corte`), salvo `--sin-recortar`.
        voz: list[list[dict]] = [[] for _ in clips]
        for i, c in enumerate(clips):
            _emitir_progreso(8 + int(i / max(1, len(clips)) * 6), f"Analizando clip {i + 1}/{len(clips)}")
            if c.stem in tts:
                voz[i] = tts[c.stem]["segmentos"]
            elif con_audio(c):
                voz[i] = transcribir(c).get("segmentos", [])
                reloj = _etapa("Whisper", reloj, c.stem)
        _emitir_progreso(14, "Preparando montaje")
        cortes = [duracion(c) if "--sin-recortar" in sys.argv else corte(c, p) for c, p in zip(clips, voz)]
    for i, c in enumerate(clips):
        cid = clip_ids_inicial[i]
        if cid in hasta:
            cortes[i] = min(duracion(c), round(hasta[cid] * FPS) / FPS)

    # `recortes.json` (lo escribe el editor de la app, en la carpeta del proyecto): por clip, `desde` (segundos del
    # inicio a quitar — los ruidos y murmullos de arranque) y `hasta` (fin absoluto, en vez del corte automático),
    # `transicion` para el borde con el siguiente clip, y ajustes de audio (volumen/silencio/audioSeparado).
    # Acepta v1 (mapa plano) y v2 ({version:2, clips:{...}, audios:[...]}).
    recortes = {}
    orden_manual: list[str] = []
    audios_extra = []
    pista_video: dict = {}
    pista_audio: dict = {}
    textos_extra: list[dict] = []
    # None = la clave no está en recortes.json (auto desde la transcripción); lista (aunque vacía) = lo que el
    # editor guardó, y una lista vacía significa «sin subtítulos», no «genéralos».
    subtitulos_edit: list[dict] | None = None
    sub_estilo: dict = {}
    rf = PROYECTO / "recortes.json"
    if rf.exists():
        try:
            leido = json.loads(rf.read_text(encoding="utf-8"))
            if isinstance(leido, dict) and leido.get("version") == 2 and isinstance(leido.get("clips"), dict):
                recortes = leido.get("clips") or {}
                orden_manual = [str(x) for x in (leido.get("orden") or []) if isinstance(x, str)]
                audios_extra = leido.get("audios") if isinstance(leido.get("audios"), list) else []
                textos_extra = leido.get("textos") if isinstance(leido.get("textos"), list) else []
                if isinstance(leido.get("subtitulos"), list):
                    subtitulos_edit = leido["subtitulos"]
                sub_estilo = leido.get("subEstilo") if isinstance(leido.get("subEstilo"), dict) else {}
                pista_video = leido.get("pistaVideo") if isinstance(leido.get("pistaVideo"), dict) else {}
                pista_audio = leido.get("pistaAudio") if isinstance(leido.get("pistaAudio"), dict) else {}
                exportar_cfg = leido.get("exportar") if isinstance(leido.get("exportar"), dict) else {}
                fmt_doc = leido.get("formato")
                if fmt_doc in FORMATOS and "--formato" not in sys.argv:
                    formato = fmt_doc
            elif isinstance(leido, dict):
                recortes = leido
        except Exception:
            recortes = {}
    clip_ids = list(clip_ids_inicial)
    clip_por_stem = {cid: (c, v, co) for cid, c, v, co in zip(clip_ids_inicial, clips, voz, cortes)}
    for cid, aj in recortes.items():
        if cid in clip_por_stem or not isinstance(aj, dict):
            continue
        f_orig = aj.get("fuente")
        if isinstance(f_orig, str) and f_orig in clip_por_stem:
            c0, v0, co0 = clip_por_stem[f_orig]
            clips.append(c0)
            voz.append(v0)
            cortes.append(duracion(c0) if aj.get("congelarEn") is not None else co0)
            clip_ids.append(cid)
    if orden_manual:
        por_id = {cid: i for i, cid in enumerate(clip_ids)}
        usados = set()
        orden_idx = []
        for nom in orden_manual:
            if nom in por_id and nom not in usados:
                usados.add(nom)
                orden_idx.append(por_id[nom])
        for i, cid in enumerate(clip_ids):
            if cid not in usados:
                orden_idx.append(i)
        clips = [clips[i] for i in orden_idx]
        voz = [voz[i] for i in orden_idx]
        cortes = [cortes[i] for i in orden_idx]
        clip_ids = [clip_ids[i] for i in orden_idx]
    # El `hasta` del editor manda sobre el corte automático (y sobre `--hasta`: es lo último que decidió la persona).
    for i, (c, cid) in enumerate(zip(clips, clip_ids)):
        r = recortes.get(cid) or {}
        h = float(r.get("hasta") or 0)
        if r.get("congelarEn") is not None:
            cortes[i] = max(MIN_PEDAZO, min(30.0, h or 2.0))
        elif h > 0:
            cortes[i] = min(duracion(c), round(h * FPS) / FPS)

    # Lo que queda de cada clip, en segundos de su fuente: de `desde` a su fin (`hasta` o el corte automático),
    # menos los pedazos que la tijera del editor mandó quitar (`quita`: rangos [a, b] del clip).
    partes: list[list[list[float]]] = []
    for i, (c, cid) in enumerate(zip(clips, clip_ids)):
        r = recortes.get(cid) or {}
        if r.get("congelarEn") is not None:
            d_f = max(MIN_PEDAZO, min(30.0, (float(r.get("hasta") or 2.0)) - float(r.get("desde") or 0.0)))
            partes.append([[0.0, d_f]])
            continue
        ini = min(max(0.0, float(r.get("desde") or 0)), max(0.0, cortes[i] - 0.5))
        segs = [[ini, cortes[i]]] if cortes[i] - ini >= MIN_PEDAZO else []
        for q in r.get("quita") or []:
            try:
                qa, qb = float(q[0]), float(q[1])
            except (TypeError, IndexError, ValueError):
                continue
            segs = quita(segs, max(0.0, qa), min(duracion(c), qb))
        partes.append([s for s in segs if s[1] - s[0] >= MIN_PEDAZO])

    # Un clip del que no queda nada (la tijera se lo llevó entero) sale del video: la unión salta de su vecino
    # anterior al siguiente, con la transición que ese anterior llevaba.
    vivos = [i for i, s in enumerate(partes) if sum(b - a for a, b in s) >= MIN_PEDAZO]
    if len(vivos) < len(clips):
        clips = [clips[i] for i in vivos]
        voz = [voz[i] for i in vivos]
        partes = [partes[i] for i in vivos]
        clip_ids = [clip_ids[i] for i in vivos]

    # `cortes` de recortes.json: los puntos donde el clip se parte en bloques propios (el «Cortar» del editor),
    # cada uno con su `transicion` de borde. Cada bloque entra en la cadena como un clip más: el `transicion`
    # del clip manda tras su último bloque, el de cada corte tras el suyo.
    piezas: list[dict] = []
    for i, (c, cid) in enumerate(zip(clips, clip_ids)):
        r = recortes.get(cid) or {}
        if r.get("congelarEn") is not None:
            piezas.append({"clip": i, "cid": cid, "segs": partes[i], "transicion": str(r.get("transicion") or ""), "transicionDur": float(r.get("transicionDur") or TRANSICION_DUR)})
            continue
        puntos = []
        for x in r.get("cortes") or []:
            try:
                t = float((x or {}).get("t"))
            except (TypeError, AttributeError):
                continue
            if 0.001 < t < duracion(c) - 0.001:
                tr = str((x or {}).get("transicion") or "")
                td = float((x or {}).get("transicionDur") or TRANSICION_DUR)
                puntos.append({"t": t, "transicion": tr if tr in TRANSICIONES else "", "transicionDur": max(0.15, min(2.0, td))})
        puntos.sort(key=lambda x: x["t"])
        # Los tramos partidos en los cortes que caen dentro: el pedazo que acaba en un corte cierra su bloque.
        atomos = []
        for s, e in partes[i]:
            pts = [p for p in puntos if s + 0.001 < p["t"] < e - 0.001]
            prev = s
            for k, p in enumerate(pts + [None]):
                b = p["t"] if p else e
                if b - prev >= MIN_PEDAZO:
                    atomos.append([prev, b, p["transicion"] if p else None, p["transicionDur"] if p else None])
                prev = b
        bloques_clip = []
        nuevo = True
        for a, b, tr, td in atomos:
            if nuevo:
                bloques_clip.append({"segs": [], "tr": None, "td": TRANSICION_DUR})
                nuevo = False
            bloques_clip[-1]["segs"].append([a, b])
            if tr is not None:
                bloques_clip[-1]["tr"] = tr
                bloques_clip[-1]["td"] = td or TRANSICION_DUR
                nuevo = True
        trans_clip = str(r.get("transicion") or "")
        td_clip = max(0.15, min(2.0, float(r.get("transicionDur") or TRANSICION_DUR)))
        for k, bq in enumerate(bloques_clip):
            piezas.append({
                "clip": i,
                "cid": cid,
                "segs": bq["segs"],
                "transicion": bq["tr"] if k < len(bloques_clip) - 1 else trans_clip,
                "transicionDur": bq["td"] if k < len(bloques_clip) - 1 else td_clip,
            })

    duras = []
    for p in piezas:
        r = recortes.get(p["cid"]) or {}
        vel = 1.0 if r.get("congelarEn") is not None else max(0.25, min(4.0, float(r.get("velocidad") or 1.0)))
        duras.append(sum(b - a for a, b in p["segs"]) / vel)
    total = sum(duras)
    if "--duracion" in sys.argv:
        i = sys.argv.index("--duracion") + 1
        if i >= len(sys.argv):
            sys.exit("--duracion necesita segundos o minutos, por ejemplo 30 s o 2 min.")
        objetivo = segundos(sys.argv[i])
        while piezas and total > objetivo:
            sobra = total - objetivo
            a, b = piezas[-1]["segs"][-1]
            if b - a - sobra >= MIN_PEDAZO:
                piezas[-1]["segs"][-1][1] = b - sobra
                duras[-1] = sum(x[1] - x[0] for x in piezas[-1]["segs"])
                total = objetivo
            else:
                total -= b - a
                piezas[-1]["segs"].pop()
                if piezas[-1]["segs"]:
                    duras[-1] = sum(x[1] - x[0] for x in piezas[-1]["segs"])
                else:
                    piezas.pop()
                    duras.pop()
        if total < objetivo - 0.5:
            print(f"Aviso: los clips duran {total:.1f} s y pediste {objetivo:.1f} s; no se estira: faltan {objetivo - total:.1f} s.")

    # Las listas por clip, compactadas a las que les queda algún bloque (el `clip` de cada pieza se reindexa).
    orden = []
    for p in piezas:
        if p["clip"] not in orden:
            orden.append(p["clip"])
    remap = {ci: k for k, ci in enumerate(orden)}
    clips = [clips[ci] for ci in orden]
    voz = [voz[ci] for ci in orden]
    clip_ids = [clip_ids[ci] for ci in orden]
    for p in piezas:
        p["clip"] = remap[p["clip"]]
    # Los tramos por clip para la nota de `transcripcion.txt`: los pedazos que quedan, ya partidos por los cortes.
    partes = []
    for ci in range(len(clips)):
        segs = []
        for p in piezas:
            if p["clip"] == ci:
                segs.extend(p["segs"])
        partes.append(segs)

    # La transición de cada borde entre bloques (el del bloque i une i con i+1), ya limitada por lo que duran
    # sus dos lados.
    tipos: list[str | None] = [None] * len(piezas)
    trans = [0.0] * len(piezas)
    for i, p in enumerate(piezas[:-1]):
        t = p["transicion"]
        if t in TRANSICIONES:
            tipos[i], trans[i] = t, max(0.15, min(2.0, float(p.get("transicionDur") or TRANSICION_DUR)))
    hay_trans = False
    for i in range(len(piezas) - 1):
        tope = min(duras[i], duras[i + 1]) - 0.2
        if trans[i] > tope:
            if trans[i]:
                print(f"Aviso: la transición de {clips[piezas[i]['clip']].stem} no cabe (quedan {tope:.1f} s): se hace más corta o se quita.")
            trans[i] = min(trans[i], max(0.0, tope))
        if trans[i] >= 0.15:
            hay_trans = True
        else:
            trans[i], tipos[i] = 0.0, None
    # Dónde arranca en la línea de salida el contenido de cada bloque: con transiciones, cada borde se come `t`
    # segundos del acumulado. Sin ninguna, cada bloque empieza donde acabó el anterior.
    S: list[float] = [0.0]
    acc = duras[0] if duras else 0.0
    for i in range(1, len(piezas)):
        t = trans[i - 1] if hay_trans else 0.0
        if hay_trans and t == 0.0:
            t = CORTE_SUTIL  # el borde sin transición elegida: fundido mínimo, igual que un corte
        S.append(acc - t)
        acc = acc - t + duras[i]
    # Los bordes para `unir`: solo si alguna transición quedó; los que no la tienen pasan con el fundido mínimo.
    bordes = [(tipos[i] or "fade", trans[i] or CORTE_SUTIL) for i in range(len(piezas) - 1)] if hay_trans else None

    segmentos, renglones = [], []
    # Las notas por clip: dónde empieza y cuánto dura en la salida, y sus tramos para `recorte_txt`.
    for ci, (c, propios) in enumerate(zip(clips, voz)):
        ps = [pi for pi, p in enumerate(piezas) if p["clip"] == ci]
        if not ps:
            continue
        ini = S[ps[0]]
        d = sum(duras[pi] for pi in ps)
        marca = " [voz TTS]" if c.stem in tts else ""
        rec = recorte_txt(partes[ci], duracion(c))
        renglones.append(f"{c.stem}{marca} ({ini:.1f}-{ini + d:.1f} s, de {duracion(c):.1f}{rec}): {' '.join(s['text'].strip() for s in propios) or '(sin voz)'}")
    # Cada tramo de cada bloque se mapea a su sitio en la salida; lo que cayó en un pedazo quitado no sale.
    for pi, p in enumerate(piezas):
        r = recortes.get(p["cid"]) or {}
        if r.get("congelarEn") is not None or r.get("reversa"):
            continue
        vel = max(0.25, min(4.0, float(r.get("velocidad") or 1.0)))
        segs = p["segs"]
        for s in voz[p["clip"]]:
            for a, b in segs:
                o0, o1 = max(s["start"], a), min(s["end"], b)
                if o1 <= o0:
                    continue
                segmentos.append({**s, "start": S[pi] + dentro(segs, a, o0) / vel, "end": S[pi] + dentro(segs, a, o1) / vel})
    if not es_post:
        (revision / "transcripcion.txt").write_text("\n".join(renglones) + "\n", encoding="utf-8", newline="\n")

    # La puerta del guion: cada clip debe decir lo que su `dialogos/esc-NN.txt` dice (solo en clips de Flow/Veo).
    malas, sin_guion = [], 0
    if not es_post:
        for c, propios in zip(clips, voz):
            if c.stem in tts:
                continue  # su audio ya es el guion: no hay nada que transcribir ni comparar
            dicho = " ".join(s["text"].strip() for s in propios)
            f = PROYECTO / "dialogos" / f"{c.stem}.txt"
            if not f.exists() or not f.read_text(encoding="utf-8").strip():
                sin_guion += bool(dicho.strip())
                continue
            esperado = f.read_text(encoding="utf-8").strip()
            rec, prec = cobertura(dicho, esperado)
            if rec < 0.75 or prec < 0.75:
                malas.append((c.stem, esperado, dicho, rec, prec))
    if sin_guion:
        print(f"Ojo: {sin_guion} clip(s) hablaron sin `dialogos/esc-NN.txt`: no se pudieron comparar con el guion.")
    if malas:
        (revision / "sospechosas.txt").write_text(
            "\n\n".join(f"{n}: esperaba «{e}»\n   oyó «{d or '(nada)'}»\n   acuerdo {r:.0%} del guion, {p:.0%} limpio" for n, e, d, r, p in malas) + "\n",
            encoding="utf-8", newline="\n")
        if "--forzar" not in sys.argv:
            print("Escenas que no dicen lo del guion:")
            for n, e, d, r, p in malas:
                print(f"  {n}: «{e}» → se oyó «{d or '(nada)'}»")
            sys.exit("Regenera esos clips y vuelve a unir (o pasa --forzar si están bien de verdad).")
        print("Se siguen con --forzar: las escenas listadas saldrán con lo que se oyó.")
    elif not es_post and (revision / "sospechosas.txt").exists():
        (revision / "sospechosas.txt").unlink()  # montaje limpio: no queda una lista vieja de un intento anterior

    res_str = sys.argv[sys.argv.index("--resolucion") + 1] if "--resolucion" in sys.argv else str(exportar_cfg.get("resolucion") or "1080p")
    lado = {"720p": 720, "1080p": 1080, "1440p": 1440, "4k": 2160}.get(res_str, 1080)
    if formato == "horizontal":
        ancho, alto = (round(lado * 16 / 9 / 2) * 2, lado)
    elif formato == "cuadrado":
        ancho, alto = (lado, lado)
    else:
        ancho, alto = (lado, round(lado * 16 / 9 / 2) * 2)
    fps_arg = sys.argv[sys.argv.index("--fps") + 1] if "--fps" in sys.argv else exportar_cfg.get("fps")
    fps_salida = int(fps_arg) if str(fps_arg) in ("24", "30", "60") else FPS
    bitrate_modo = sys.argv[sys.argv.index("--bitrate") + 1] if "--bitrate" in sys.argv else str(exportar_cfg.get("bitrate") or "auto")
    codec_modo = sys.argv[sys.argv.index("--codec") + 1] if "--codec" in sys.argv else str(exportar_cfg.get("codec") or "h264")
    if codec_modo not in ("h264", "hevc"):
        codec_modo = "h264"
    audio_bitrate = sys.argv[sys.argv.index("--audiobitrate") + 1] if "--audiobitrate" in sys.argv else str(exportar_cfg.get("audioBitrate") or "192k")
    if audio_bitrate not in ("128k", "192k", "256k", "320k"):
        audio_bitrate = "192k"

    largo = S[-1] + duras[-1] if duras else 0.0
    print(f"Uniendo {len(clips)} clips a {ancho}x{alto}@{fps_salida}fps ({bitrate_modo}): {largo:.1f} s…")
    # Las escenas TTS entran con su audio cambiado (`revision/esc-NN-voz.mp4`); las demás, el clip de Veo tal cual.
    # Cada bloque (los `cortes` del editor) es una pieza más en la cadena.
    clips_final = []
    audios = []
    piezas_meta = []
    audios_extra = cargar_audios()
    silencio_global = bool(pista_audio.get("silenciada"))
    oculto_global = bool(pista_video.get("oculta"))
    for p in piezas:
        c = clips[p["clip"]]
        cid = p["cid"]
        clips_final.append(tts[c.stem]["mp4"] if (cid == c.stem and c.stem in tts) else c)
        r = recortes.get(cid) or {}
        vol_c = float(r.get("volumen", 1) if r.get("volumen") is not None else 1)
        mudo_c = silencio_global or bool(r.get("silencio")) or bool(r.get("audioSeparado") and not tts.get(c.stem)) or vol_c <= 0.001
        audios.append({
            "volumen": 0.0 if mudo_c else vol_c,
            "silencio": mudo_c,
            "fadeIn": float(r.get("fadeIn", 0) or 0),
            "fadeOut": float(r.get("fadeOut", 0) or 0),
            "audioOffset": float(r.get("audioOffset", 0) or 0),
        })
        piezas_meta.append({
            "velocidad": r.get("velocidad", 1.0),
            "reversa": bool(r.get("reversa")),
            "congelarEn": r.get("congelarEn"),
            "crop": r.get("crop"),
            "color": r.get("color"),
            "keyframes": r.get("keyframes"),
            "videoOculto": oculto_global,
        })
    voz_rangos: list[tuple[float, float]] = []
    for pi, pz in enumerate(piezas):
        if not audios[pi]["silencio"]:
            voz_rangos.append((S[pi], S[pi] + duras[pi]))
    # Si la pista separada ya tiene inicio/fin explícitos, se respeta su recorte/posición; si fin==0, sigue los tramos.
    audios_extra_final = []
    for a in ([] if silencio_global else audios_extra):
        oc = a.get("origenClip")
        if oc and not (a.get("fin", 0) > a.get("inicio", 0)):
            indices = [i for i, cid in enumerate(clip_ids) if cid == oc]
            if indices:
                ci = indices[0]
                for pi, pz in enumerate(piezas):
                    if pz["clip"] != ci:
                        continue
                    for seg in pz["segs"]:
                        a0, b0 = float(seg[0]), float(seg[1])
                        if b0 - a0 < 0.05:
                            continue
                        audios_extra_final.append({**a, "ruta": a["src"], "inicio": a0, "fin": b0, "en": S[pi] + dentro(pz["segs"], pz["segs"][0][0], a0)})
                continue
        if not a.get("silencio") and oc:
            voz_rangos.append((a["en"], a["en"] + max(0.0, (a["fin"] - a["inicio"]) if a["fin"] > a["inicio"] else 0.0)))
        audios_extra_final.append({**a, "ruta": a["src"]})
    montaje = unir(clips_final, [list(map(tuple, p["segs"])) for p in piezas], bordes, ancho, alto, audios=audios, audios_extra=audios_extra_final, voz_rangos=voz_rangos, piezas_meta=piezas_meta, fps_salida=fps_salida, limpiar_audio=not es_post)
    reloj = _etapa("Preparar montaje", reloj)

    if es_post:
        # En --post el video fuente ya trae sus subtítulos quemados: volver a quemarlos los duplica. Solo pasan los
        # textos overlay que el usuario agregó encima.
        con_ass = bool(textos_extra)
    else:
        (revision / "transcripcion.json").write_text(json.dumps(segmentos, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
        con_ass = ("--sin-subtitulos" not in sys.argv) or bool(textos_extra)

    # `fontsdir` quema las mismas fuentes de la vista previa (Inter y cía., en video-base/assets/fonts) en vez de
    # las del sistema: sin esto el estilo se veía con otra tipografía y no se parecía al editor.
    fuentes_ass = "'" + (SKILL / "assets" / "fonts").as_posix().replace(":", "\\:") + "'"
    # Los subtítulos y textos se dibujan con el MISMO motor de la vista previa: el proyecto Remotion de
    # video-base/overlays renderiza el CSS y las fuentes idénticos a un .mov sin pérdida con alpha y ffmpeg lo
    # superpone — el MP4 lleva los mismos píxeles que el monitor. Si node/Remotion falla, se cae al ASS.
    overlays_mov: Path | None = None
    subs_overlay = None
    if not es_post and "--sin-subtitulos" not in sys.argv:
        subs_overlay = subtitulos_edit if subtitulos_edit is not None else (subs_de_segmentos(segmentos) or None)
    if subs_overlay or textos_extra:
        props_p = revision / "overlays.json"
        props_p.write_text(json.dumps({
            "ancho": ancho, "alto": alto, "fps": fps_salida, "duracion": round(largo + 0.2, 2),
            "formato": formato, "subtitulos": subs_overlay or [], "subEstilo": sub_estilo,
            "textos": textos_extra,
        }, ensure_ascii=False), encoding="utf-8")
        candidato = revision / "overlays.mov"
        try:
            if _render_overlay(props_p, candidato) and candidato.exists():
                overlays_mov = candidato
            else:
                print("El render de overlays no terminó bien (Remotion); se queman con ASS.")
                overlays_mov = None
        except Exception as e:
            print(f"Overlays con Remotion no disponibles ({e}); se queman con ASS.")
            overlays_mov = None
    video = ["-vf", f"subtitles=subtitulos.ass:fontsdir={fuentes_ass}:charenc=UTF-8"] if (con_ass and overlays_mov is None) else []
    if con_ass and overlays_mov is None:
        subs_p = subtitulos_edit if (subtitulos_edit is not None and not es_post and "--sin-subtitulos" not in sys.argv) else None
        if subs_p is None and not es_post and "--sin-subtitulos" not in sys.argv:
            # Sin clave en recortes.json: la previa auto-carga los subtítulos de la transcripción — el export hace
            # lo mismo (mismos bloques de 3 palabras y tiempos) para dibujar exactamente lo que se ve.
            subs_p = subs_de_segmentos(segmentos) or None
        blqs = [] if ("--sin-subtitulos" in sys.argv or es_post or subs_p is not None) else bloques(segmentos)
        (revision / "subtitulos.ass").write_text(
            ass(blqs, ancho, alto, sub_estilo=sub_estilo, textos=textos_extra, subs_palabras=subs_p),
            encoding="utf-8-sig",
            newline="\n",
        )
    if overlays_mov is not None or con_ass:
        reloj = _etapa("Subtítulos y textos", reloj, "Remotion" if overlays_mov is not None else "ASS")
    # El encoder de la computadora (`encoder_video`: NVENC/QSV/VideoToolbox/Media Foundation si `equipo.json` dice que
    # ganó, H.264 o HEVC), con la misma meta que libx264/libx265: CRF 18 en «auto» o la tasa del preset. Si el de
    # hardware no abre hoy, por software.
    tasa = TASAS.get(bitrate_modo)
    enc_args = encoder_video(18, codec_modo, tasa)
    if not enc_args[1].startswith("lib") and not encoder_abre(enc_args, ancho, alto):
        print(f"El encoder {enc_args[1]} no abre en esta computadora: se codifica por software.")
        enc_args = encoder_software(18, codec_modo, tasa)
    # El montaje, la capa y la codificación en una pasada (`montar_y_codificar`), desde revision/: la ruta del filtro
    # `subtitles` en Windows (C:\…) rompe su sintaxis. El audio del montaje sale aparte para el master, y luego se junta
    # con el video sin volver a codificarlo.
    (revision / "crudo.mkv").unlink(missing_ok=True)  # el montaje intermedio de antes: ocupaba disco y ya no se usa
    crudo = revision / "crudo.wav"
    video_tmp = revision / "video.mp4"
    montar_y_codificar(montaje, overlays_mov, video, [*enc_args, "-r", str(fps_salida), "-color_primaries", "bt709",
                       "-color_trc", "bt709", "-colorspace", "bt709"], video_tmp, crudo, largo, revision)
    reloj = _etapa("Montaje y codificación", reloj)
    if es_post:
        audio = crudo
    else:
        _emitir_progreso(93, "Masterizando audio")
        audio = revision / "audio.wav"
        subprocess.run(["node", str(BASE / "masterizar.mjs"), str(crudo), str(audio)], check=True)
        reloj = _etapa("Master de audio", reloj)
    _emitir_progreso(96, "Guardando el MP4")
    etiqueta = ["-tag:v", "hvc1"] if "hvc1" in enc_args else []
    ffmpeg("-i", str(video_tmp), "-i", str(audio), "-map", "0:v", "-map", "1:a", "-c:v", "copy", *etiqueta,
           "-c:a", "aac", "-b:a", audio_bitrate, "-movflags", "+faststart", str(final_tmp))
    video_tmp.unlink(missing_ok=True)
    crudo.unlink(missing_ok=True)
    _reemplazar_seguro(final_tmp, final)
    reloj = _etapa("Audio y MP4", reloj)
    # La portada como primer fotograma (PORTADA.md de video-base): unir.py rearma el video desde los clips y la
    # perdería; si el proyecto la tiene, se vuelve a poner (`portada.mjs` la marca y no la duplica). En horizontal
    # no entra: ahí `portada.png` es la miniatura de YouTube.
    if alto > ancho:
        portada = next((PROYECTO / p for p in [f"portada/{final.stem}.png", f"portada/{final.stem}.jpg",
                                              "portada.png", "public/portada.png",
                                              "portada/portada.png", "portada/portada.jpg"]
                        if (PROYECTO / p).is_file()), None)
        if portada:
            subprocess.run(["node", str(BASE / "portada.mjs"), str(final), str(portada)], check=False)
            reloj = _etapa("Portada", reloj)
    if overlays_mov is None and (subs_overlay or textos_extra):
        print("Los subtítulos salieron con ASS porque Remotion falló: el próximo export no reutiliza este MP4.")
    else:
        _apuntar(registro, clave, final)
    _emitir_progreso(100, "Completado")
    print(f"Listo: {final}")
    if not es_post:
        print(f"Transcripción, para compararla con el guion: {revision / 'transcripcion.txt'}")


if __name__ == "__main__":
    main()
