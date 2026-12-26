"""
De dónde sale un chiste visual, y el metraje que se baja: el video de la noticia, un clip con licencia de los bancos o, con
los límites de origen.py, el de otra persona. Se baja solo el tramo que se usa, a `public/videos/<nombre>.mp4`.

    python metraje.py buscar "<qué>" [n]
        Lo que sirve para esa idea, en el orden en que se elige: lo que la plantilla ya dibuja, las páginas de la noticia
        que ya se leyeron, los bancos con licencia y, al final, n videos de YouTube (8 por defecto) con su duración, canal,
        título y URL, que son de otros. En inglés y en pocas palabras ("empty office", "printer jam").

    python metraje.py bajar <url o referencia> <desde> <hasta> public/videos/<nombre>.mp4 [--llenar | --tal-cual]
        La referencia es la de un banco, tal cual la da `buscar` (mixkit:, commons:, nasa:, archive:): su licencia y su
        página quedan junto al clip, en `<nombre>.origen.json`, de donde las toma hacer.py.
        Baja solo ese tramo (segundos del original, o m:ss), lo recodifica como pide public/ (30 fps, -bf 0 -g 15, sin
        audio) y lo deja en 1920x1080: si no es 16:9, centrado sobre el fondo del episodio, así las coordenadas de `clip()`
        siguen siendo de 1920x1080. Con --llenar recorta las orillas para llenar el cuadro (una caricatura en 4:3, un meme
        con bandas negras). Con --tal-cual conserva su tamaño (para ponerlo dentro de una captura con `video=`).
        Deja junto a él una hoja de cuadros (<nombre>-hoja.png) para comprobar que es el momento que querías.

    python metraje.py lista
        El metraje que ya está en la carpeta del noticiero (`metraje/`, junto a los episodios): su id, lo que dura y qué
        es. Va en momentos.json con su id, sin bajarlo otra vez; lo deja ahí `hacer.py` cada vez que baja uno nuevo.

YouTube va de uno en uno en toda la máquina (`turno_youtube`). Si la descarga normal falla o sale de menos de 720p,
reintenta una vez con el cliente web_embedded, que en octubre de 2026 sí daba 1080p (como fuente.py), y se queda con la
mejor de las dos.
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import ffmpeg_h264, hermit, turno_youtube  # noqa: E402
from disco import guardar_json  # noqa: E402  comun.py deja video-base en sys.path
from origen import BANCOS  # noqa: E402

FONDO = "0x0d0d10"  # COLOR.fondo de la plantilla


def segundos(t: str) -> float:
    s = 0.0
    for parte in t.split(":"):
        s = s * 60 + float(parte)
    return s


PROPIAS = (
    ("`sello`", "el veredicto en una o dos palabras, de golpe sobre la prueba"),
    ("`rotulo` con `tacha`", "sale la palabra oficial, se tacha y la cambia la de verdad"),
    ("`etiquetas` y `ovalo`, `flecha`, `mano`", "lo que la cita dice sin querer, señalado"),
    ("`diagrama` con `cambios`", "el nodo que se pone rojo y cambia su texto cuando la voz lo dice"),
    ("`v` con un duelo o unas tarjetas (ESCENAS.md)", "la promesa contra la cifra; tres cosas que entran una por una"),
)


def paginas_leidas(que: str) -> list[str]:
    """Las páginas de la noticia ya leídas, primero las que nombran lo que se busca: su captura es la mejor imagen."""
    from verificar import raices, textos
    indices = [Path("fuentes") / d / "indice.json" for d in ("textos", "plan/textos")]
    urls = [u for i in indices if i.exists() for u in json.loads(i.read_text(encoding="utf8"))]
    from verificar import clave
    leidos, busca = textos(), raices(que)
    cuantas = lambda u: len(busca & raices(leidos[clave(u)].read_text(encoding="utf8"))) if leidos[clave(u)].exists() else 0
    return sorted(dict.fromkeys(urls), key=lambda u: -cuantas(u))


def en_los_bancos(que: str) -> list[dict]:
    """Los candidatos con licencia de esa idea: `una_idea` del buscador que comparten los estilos (MATERIAL.md de video-base)."""
    import importlib.util
    from concurrent.futures import ThreadPoolExecutor
    guion = Path(__file__).resolve().parents[2] / "video-documental" / "scripts" / "buscar.py"
    if not guion.exists():
        return []
    espec = importlib.util.spec_from_file_location("buscar_en_bancos", guion)
    modulo = importlib.util.module_from_spec(espec)
    espec.loader.exec_module(modulo)
    with ThreadPoolExecutor(3) as pool:
        ideas = pool.map(modulo.una_idea, (que, f"archivo:{que}", f"foto:{que}"))
        return list({c["ref"]: c for i in ideas for c in i["candidatos"]}.values())


def buscar(que: str, n: int) -> None:
    """Lo propio, la noticia, los bancos y, al final, lo de otros: el orden en que se elige un chiste visual."""
    print("1. Lo que la plantilla ya dibuja, sin bajar nada:")
    for pieza, para in PROPIAS:
        print(f"   {pieza}: {para}")
    print("\n2. La captura de la noticia (`fuente` con su `cita`), de lo ya leído:")
    print("\n".join(f"   {u}" for u in paginas_leidas(que)[:6]) or "   nada todavía: léelo con leer.mjs o buscar.mjs")
    print("\n3. Con licencia: la referencia va tal cual en la `url` del clip o de la imagen:")
    print("\n".join(f"   {c['ref']} · {c['titulo']} · {c['de']}" for c in en_los_bancos(que)) or "   nada: prueba con otra palabra, en inglés y más simple")
    print("\n4. De otras personas, solo si nada de lo de arriba sirve. Es `\"origen\": \"ajeno\"`: 3 s como mucho, uno cada dos minutos (uno en un\n"
          "   short), nunca al abrir, y con un rótulo o un sello encima. Si es el video de la noticia, `\"origen\": \"noticia\"`:", flush=True)
    de_youtube(que, n)


def de_youtube(que: str, n: int) -> None:
    # Sin turno: una búsqueda es una petición ligera, no una descarga. En el-diff-10 (25 de octubre), nueve búsquedas de
    # cuatro agentes de clip esperaron en fila detrás de la descarga del video del tema, y los clips tardaron 17 minutos.
    r = hermit("-m", "yt_dlp", f"ytsearch{n}:{que}", "--flat-playlist", "--dump-json", "--no-warnings",
              capture_output=True, text=True, encoding="utf8")
    if r.returncode != 0:
        sys.exit(r.stderr[-1500:])
    for linea in r.stdout.splitlines():
        e = json.loads(linea)
        d = e.get("duration") or 0
        print(f"   {int(d // 60)}:{int(d % 60):02d} | {e.get('channel') or e.get('uploader') or '?'} | {e.get('title')}\n"
              f"         https://www.youtube.com/watch?v={e['id']}")


def alto(video: Path) -> int:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=height", "-of",
                        "csv=p=0", str(video)], capture_output=True, text=True)
    return int(r.stdout.strip() or 0)


def de_un_banco(ref: str, desde: float, hasta: float, crudo: Path) -> dict:
    """El tramo de un clip de los bancos a `crudo`; devuelve lo que hay que decir de él: su licencia y su página."""
    from bancos import Falla, bajar_a, resolver  # de video-base, que comun.py deja en sys.path
    try:
        de = resolver("clip", ref)
        entero = crudo.with_name("entero" + (Path(de["url"].split("?")[0]).suffix or ".mp4"))
        bajar_a(de["url"], entero)
    except Falla as e:
        sys.exit(f"{ref}: {e}")
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", "-ss", str(desde), "-t", str(hasta - desde), "-i", str(entero), "-an",
                    "-c:v", "libx264", "-crf", "14", "-preset", "veryfast", "-pix_fmt", "yuv420p", str(crudo)], check=True)
    return {k: de[k] for k in ("licencia", "pagina", "revisar") if de.get(k)}


def bajar(url: str, desde: float, hasta: float, salida: Path, tal_cual: bool, llenar: bool) -> None:
    salida.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        crudo, otro = Path(tmp) / "crudo.mp4", Path(tmp) / "otro.mp4"
        if url.startswith(BANCOS):
            guardar_json(salida.with_suffix(".origen.json"), de_un_banco(url, desde, hasta, crudo))
            return acomodar(crudo, salida, tal_cual, llenar)
        base = ["-m", "yt_dlp", "-f", "bv*[height<=1080]+ba/b", "--merge-output-format", "mp4", "--download-sections",
                f"*{desde}-{hasta}", "--force-keyframes-at-cuts", "--no-progress", "--no-warnings"]
        with turno_youtube():
            hermit(*base, "-o", str(crudo), url)
            if "youtu" in url and (not crudo.exists() or alto(crudo) < 720):
                print("-- reintento con el cliente web_embedded --", flush=True)
                hermit(*base, "--extractor-args", "youtube:player_client=web_embedded", "-o", str(otro), url)
                if otro.exists() and (not crudo.exists() or alto(otro) > alto(crudo)):
                    otro.replace(crudo)
        if not crudo.exists():
            sys.exit("yt-dlp no pudo bajar el tramo (arriba dice por qué). No pruebes otros clientes: acaban en 429.")
        acomodar(crudo, salida, tal_cual, llenar)


def acomodar(crudo: Path, salida: Path, tal_cual: bool, llenar: bool) -> None:
    """El tramo bajado, como lo pide public/, y su hoja de cuadros para mirarlo."""
    print(f"bajado a {alto(crudo)}p")
    if tal_cual:
        vf = "fps=30"
    elif llenar:
        # Quita antes las bandas negras que traiga el video, para llenar con la imagen y no con las bandas.
        vf = "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,fps=30"
        caja = subprocess.run(["ffmpeg", "-nostdin", "-v", "info", "-i", str(crudo), "-vf", "cropdetect=24:2:0",
                               "-frames:v", "90", "-f", "null", "-"], capture_output=True, text=True,
                              encoding="utf8", errors="replace").stderr.rsplit("crop=", 1)
        if len(caja) == 2:
            vf = f"crop={caja[1].split()[0]}," + vf
    else:
        vf = (f"scale=1920:1080:force_original_aspect_ratio=decrease,"
              f"pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color={FONDO},setsar=1,fps=30")
    ffmpeg_h264(lambda h264: ["-i", str(crudo), "-vf", vf, *h264, "-bf", "0", "-g", "15", "-pix_fmt", "yuv420p",
                               "-an", str(salida)], crf=18)
    dura = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                 str(salida)], capture_output=True, text=True).stdout.strip())
    hoja = salida.with_name(salida.stem + "-hoja.png")
    pasos = ",".join(f"{dura * i / 8:.2f}" for i in range(8))
    subprocess.run([sys.executable, str(Path(__file__).with_name("cuadros.py")), "hoja", str(salida), pasos, str(hoja)],
                   check=True)
    print(f"{salida} ({dura:.1f} s) · hoja: {hoja}")


def lista() -> None:
    """Lo que ya hay en la carpeta del noticiero: desde un episodio, la de arriba."""
    aqui = Path.cwd()
    carpeta = (aqui.parent if (aqui / "src" / "Video.tsx").exists() else aqui) / "metraje"
    indice = json.loads((carpeta / "indice.json").read_text(encoding="utf8")) if (carpeta / "indice.json").exists() else {}
    videos = sorted(carpeta.glob("*.mp4"))
    if not videos:
        print("Aún no hay metraje guardado: cada clip nuevo va en `clips` con su url, desde, hasta y origen.")
    for v in videos:
        dura = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(v)],
                              capture_output=True, text=True).stdout.strip()
        d = indice.get(v.stem, {})
        print(f"{v.stem} · {float(dura or 0):.1f} s · {d.get('que', '')} · "
              + (d.get("licencia") or d.get("origen") or "sin origen: cuenta como ajeno"))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    if a[:1] == ["lista"]:
        lista()
    elif len(a) >= 2 and a[0] == "buscar":
        buscar(a[1], int(a[2]) if len(a) > 2 else 8)
    elif len(a) == 5 and a[0] == "bajar":
        bajar(a[1], segundos(a[2]), segundos(a[3]), Path(a[4]), "--tal-cual" in sys.argv, "--llenar" in sys.argv)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
