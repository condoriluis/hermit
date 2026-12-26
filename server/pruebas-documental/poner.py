"""poner.py — los dos proyectos de prueba del documental, con una persona modelada por código y hechos inventados.

    python server/pruebas-documental/poner.py <carpeta> [torre|lago] [--formato vertical|horizontal]   dibuja el proyecto
    python server/pruebas-documental/poner.py <carpeta> --archivo [torre|lago]                          solo las imágenes de archivo
    python server/pruebas-documental/poner.py <proyecto> --hacer [opciones de hacer.py]                 lo renderiza
    python server/pruebas-documental/poner.py <proyecto> --cuadros 1.5,12,30 <salida.png> [--aspecto luz]   cuadros sueltos
    python server/pruebas-documental/poner.py <carpeta> torre --formato vertical --cuadros 1.5,12 <salida.png>   lo crea y los saca

Una computadora nueva necesita lo que ya pide Hermit: Node 22, FFmpeg, Chrome (o Edge; su ruta en CHROME si no lo
encuentra) y Python con NumPy, Pillow, OpenCV y soundfile. No llama a ningún servicio ni baja nada, menos los paquetes de
la plantilla (`npm ci`, una vez), que se pueden dar ya puestos con DOCUMENTAL_MODULOS=<carpeta node_modules>.

La voz son sílabas sintéticas con su texto y sus tiempos ya sabidos, así que no se transcribe. El recorte de la persona
sale de su propio modelo, con el alfa de verdad (pelo y dedos): el modelo que recorta a una persona real (matte.py) no se
prueba aquí. El archivo (una vez por proyecto, para los dos formatos) tarda de 10 a 20 minutos sin tarjeta de video.
"""
import hashlib
import json
import os
import re
import runpy
import shutil
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILLS = AQUI.parent.parent / "skills"
DOC = SKILLS / "video-documental"
sys.path.insert(0, str(AQUI))
sys.path.append(str(AQUI.parent / "pruebas-clips"))
os.environ["HERMIT_SKILLS"] = str(SKILLS)
import guion  # noqa: E402

FPS, TASA = 30, 48000
QUIEN = {"torre": ("a", 196, 1.12, "taller"), "lago": ("b", 118, 0.96, "estudio")}


def dibujar(pedidos: list[dict], carpeta: Path, nombre: str) -> None:
    lista = carpeta / f"_{nombre}.json"
    lista.parent.mkdir(parents=True, exist_ok=True)
    lista.write_text(json.dumps(pedidos), encoding="utf-8")
    r = subprocess.run(["node", str(AQUI / "dibujar.mjs"), str(lista)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    lista.unlink(missing_ok=True)
    if r.returncode:
        sys.exit(f"✗ {nombre}: {(r.stderr or r.stdout)[-800:]}")


def archivo(carpeta: Path, cual: str) -> Path:
    """Las fotos y los clips del archivo inventado: una sola vez, cuadrados, para los dos formatos."""
    fuera = carpeta / "archivo" / cual

    def uno(cosa) -> None:
        nombre, escena, o = cosa
        salida = fuera / nombre
        if salida.exists():
            return
        lado = o.get("lado", 900 if "dura" in o else 1400)
        fps = o.get("fps", 15 if cual == "torre" else 24)
        tiempos = [round(k / fps, 4) for k in range(round(o["dura"] * fps))] if "dura" in o else [o.get("t", 1)]
        tmp = salida.with_name("_" + salida.name)
        dibujar([{"que": "escena", "nombre": escena, "w": lado, "h": lado, "tiempos": tiempos, "fps": fps, "muestras": 1 if "dura" in o else 2,
                  "punto": o.get("punto", [0, 0]), "acerca": o.get("acerca", 1), "salida": str(tmp)}], fuera, salida.stem)
        tmp.replace(salida)
        print(f"  {cual}: {nombre}", flush=True)

    with ThreadPoolExecutor(3) as ex:
        list(ex.map(uno, guion.ARCHIVO[cual]))
    fondo = fuera / "fondo.jpg"
    if not fondo.exists():
        dibujar([{"que": "escena", "nombre": QUIEN[cual][3], "w": 1920, "h": 1920, "tiempos": [1], "filtro": "gblur=sigma=13", "salida": str(fondo)}], fuera, "fondo")
    return fuera


def voz(texto: str, tono: float, timbre: float):
    """Las sílabas de la «voz», palabra por palabra, con el segundo de cada una; y su fuerza en cada cuadro, para la boca."""
    import dibujo
    import numpy as np

    azar = np.random.default_rng(5)
    trozos, palabras, van = [np.zeros(int(0.12 * TASA))], [], int(0.12 * TASA)
    calla = lambda s: (trozos.append(np.zeros(int(s * TASA))), int(s * TASA))[1]
    for bloque in texto.split("|"):
        for frase in re.findall(r"[^.!?:]+[.!?:]+", bloque):
            ps = frase.split()
            silabas = [re.findall(r"[aeiouáéíóúü]+", p.lower()) or ["e"] for p in ps]
            total, k = sum(map(len, silabas)), 0
            for p, ss in zip(ps, silabas):
                a = van
                for j, s in enumerate(ss):
                    u = k / max(total - 1, 1)
                    f = tono * (1.12 - 0.27 * u) * (1.06 if j == max(0, len(ss) - 2) else 0.94) * azar.uniform(0.97, 1.03)
                    dura = azar.uniform(0.88, 1.14) / 6.4 * (1.4 if k == total - 1 else 1)
                    onda = dibujo._silaba(s.translate(dibujo.SIN_TILDE)[0], (f, f * 0.95), dura, timbre, azar)
                    trozos.append(onda)
                    van += len(onda)
                    k += 1
                palabras.append({"w": p, "s": round(a / TASA, 3), "e": round(van / TASA, 3)})
                van += calla(0.14 if p[-1] in ",;" else 0.012)
            van += calla(0.24)
        van += calla(0.38)
    onda = np.concatenate([*trozos, np.zeros(int(2 * TASA))])
    onda *= 0.5 / np.abs(onda).max()
    n = len(onda) // (TASA // FPS)
    fuerza = np.sqrt((onda[: n * (TASA // FPS)].reshape(n, -1) ** 2).mean(1))
    return onda, palabras, [round(float(v), 3) for v in np.clip(fuerza / (fuerza.max() * 0.8), 0, 1)]


def paginas(cual: str) -> str:
    """La página inventada que enseña el video. Se sirve desde esta computadora mientras se captura."""
    t = {"torre": ("Archivo del valle de Ormes", "El traslado de la torre", "Expediente 114 · octubre de 1952",
                   ["La torre recorrió 312 metros sobre dos rieles.", "La obra duró 19 días, con paradas por lluvia.", "Se usaron 42 ruedas de vagón y un cabrestante movido a mano.",
                    "La cuarta noche se midió una inclinación y la obra se detuvo hasta la mañana.", "El reloj no dejó de andar."], "#f3efe6", "#2a2520", "Georgia,serif"),
         "lago": ("Estación del lago Nerva", "Registro de grietas", "Campaña 6 · hoja 2",
                  ["Primera noche: 1,200 grietas contadas en 11 horas.", "Espesor del hielo junto al micrófono: 48 centímetros.", "El registro se detiene a las 4:10, cuando empieza a nevar.",
                   "En seis inviernos, las noches de escucha dan un tercio menos de grietas."], "#ffffff", "#14242b", "Arial,sans-serif")}[cual]
    titulo, h1, sub, ps, fondo, tinta, letra = t
    return (f"<!doctype html><html lang='es'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>{h1}</title>"
            f"<style>body{{margin:0;background:{fondo};color:{tinta};font:19px/1.55 {letra}}}header{{padding:18px 26px;border-bottom:3px solid {tinta};font-weight:700}}"
            f"main{{padding:26px;max-width:none}}h1{{font-size:46px;line-height:1.1;margin:.2em 0}}small{{opacity:.7}}p{{margin:.75em 0;font-size:27px;line-height:1.35}}footer{{padding:20px 26px;opacity:.6;font-size:15px}}</style>"
            f"<header>{titulo}</header><main><small>{sub}</small><h1>{h1}</h1>{''.join(f'<p>{p}</p>' for p in ps)}</main><footer>Página inventada para una prueba.</footer></html>")


class Servidor:
    """Sirve las páginas inventadas en 127.0.0.1 mientras dure el `with`."""

    def __enter__(self):
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

        class H(BaseHTTPRequestHandler):
            def do_GET(self):  # noqa: N802
                cual = self.path.strip("/").removesuffix(".html")
                self.send_response(200 if cual in QUIEN else 404)
                self.send_header("content-type", "text/html; charset=utf-8")
                self.end_headers()
                if cual in QUIEN:
                    self.wfile.write(paginas(cual).encode())

            def log_message(self, *a):
                pass

        # Dos proyectos a la vez comparten la página: el segundo espera su turno.
        for vez in range(600):
            try:
                self.s = ThreadingHTTPServer(("127.0.0.1", guion.PUERTO), H)
                break
            except OSError:
                if vez == 599:
                    raise
                time.sleep(0.5)
        threading.Thread(target=self.s.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *a):
        self.s.shutdown()
        self.s.server_close()


def poner(carpeta: Path, cual: str, formato: str) -> Path:
    """El proyecto como lo deja `nuevo.py`, con la grabación modelada, su transcripción y su `momentos.json`."""
    import numpy as np
    import soundfile as sf

    sys.path.insert(0, str(DOC / "scripts"))
    import nuevo

    vertical = formato == "vertical"
    destino = carpeta / f"{cual}-{formato}"
    if ya := os.environ.get("DOCUMENTAL_MODULOS"):
        nuevo.modulos = lambda d: (d / "node_modules").exists() or os.symlink(ya, d / "node_modules")
    if not destino.exists():
        nuevo.crear(destino, vertical)
    shutil.copytree(archivo(carpeta, cual), destino / "fuentes" / "archivo", dirs_exist_ok=True)
    quien, tono, timbre, _ = QUIEN[cual]
    onda, palabras, fuerza = voz(getattr(guion, cual.upper()), tono, timbre)
    (destino / "work" / "tx" / "words.json").write_text(json.dumps(palabras, ensure_ascii=False, indent=0), encoding="utf-8")
    sf.write(destino / "public" / "assets" / "media" / "vo.wav", np.repeat(onda[:, None], 2, 1).astype(np.float32), TASA, subtype="PCM_24")
    (destino / "work" / "voz.json").write_text(json.dumps(fuerza), encoding="utf-8")
    momentos = guion.momentos(cual, vertical)
    (destino / "momentos.json").write_text(json.dumps(momentos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return destino


def _tramos(momentos: list[dict], cola: float) -> list[tuple[int, int]]:
    """Los cuadros en que se ve la cámara: lo demás no se dibuja."""
    fuera = []
    for x in momentos:
        if x["ve"] == "cara" or x.get("forma") == "mundo":
            fuera.append((max(0, round(x["t0"] * FPS) - 2), round(x["t1"] * FPS) + 3))
    return fuera


def camara(destino: Path, cual: str, solo: list[int] | None = None) -> None:
    """La cámara (`cam_raw.mp4`) y los recortes de la persona. `solo`: esos cuadros sueltos, y cada tramo queda quieto en el suyo."""
    import director
    quien = QUIEN[cual][0]
    w, h = director.W, director.H
    fuerza = json.loads((destino / "work" / "voz.json").read_text(encoding="utf-8"))
    p = director.plan(json.loads((destino / "momentos.json").read_text(encoding="utf-8")), director.despegar(json.loads((destino / "work/tx/words.json").read_text(encoding="utf-8"))))
    n = round(p["dur"] * FPS)
    gestos = [[round(x["t0"] + .1, 2), round(x["t1"] - .1, 2), k % 4] for k, x in enumerate(p["momentos"]) if x["ve"] == "cara"]
    media, obra = destino / "public/assets/media", destino / "work/persona"
    obra.mkdir(exist_ok=True)
    tramos = [(a, min(b, n)) for a, b in _tramos(p["momentos"], p["cola"])]
    if solo is not None:
        tramos = [(a, b) for a, b in tramos if any(a <= f < b for f in solo)]
    de = lambda a, b: [next(f for f in solo if a <= f < b)] if solo is not None else list(range(a, b))
    base = {"que": "persona", "quien": quien, "w": w, "h": h, "voz": fuerza, "gestos": gestos}
    fondo = destino / "fuentes/archivo/fondo.jpg"
    pedidos = [{**base, "cuadros": de(a, b), "fondo": f"/disco/{fondo}", "salida": str(obra / f"{a}.mp4")} for a, b in tramos]
    firma_t = 1_700_000_000
    cortes = []
    for x in p["momentos"]:
        if not x.get("recorte"):
            continue
        desde = director.mega_en(x) if x.get("mega") and x.get("forma") != "mundo" else x["t0"]
        a, b = round(desde * FPS), round(x["t1"] * FPS)
        if solo is not None and not any(a <= f < b for f in solo):
            continue
        firma = hashlib.sha1(f"{desde:.3f}-{x['t1'] - desde:.3f}-{firma_t * 10**9}".encode()).hexdigest()[:10]
        salida = media / f"recorte-{firma}.webm"
        cortes.append((salida, b - a))
        pedidos.append({**base, "cuadros": de(a, b), "salida": str(salida)})
    # De tres en tres: cada uno abre su Chrome.
    grupos = [g for g in (pedidos[k::3] for k in range(3)) if g]
    with ThreadPoolExecutor(3) as ex:
        list(ex.map(lambda kg: dibujar(kg[1], obra, f"p{kg[0]}"), enumerate(grupos)))
    lista, van = [], 0
    def quieto(cuantos: int) -> None:
        if cuantos <= 0:
            return
        s = obra / f"q{cuantos}.mp4"
        if not s.exists():
            ff("-f", "lavfi", "-i", f"color=c=#201c18:s={w}x{h}:r=30", "-frames:v", str(cuantos), *X264, str(s))
        lista.append(s)
    for a, b in tramos:
        quieto(a - van)
        s = obra / f"{a}.mp4"
        if solo is not None:
            t = obra / f"{a}-q.mp4"
            ff("-i", str(s), "-vf", f"tpad=stop_mode=clone:stop={b - a - 1}", *X264, str(t))
            s = t
        lista.append(s)
        van = b
    quieto(n - van)
    (obra / "lista.txt").write_text("".join(f"file '{s}'\n" for s in lista), encoding="utf-8")
    ff("-f", "concat", "-safe", "0", "-i", str(obra / "lista.txt"), "-c", "copy", str(media / "cam_raw.mp4"))
    os.utime(media / "cam_raw.mp4", (firma_t, firma_t))
    # Con cuadros sueltos la persona se queda quieta: antes de renderizar hay que volver a modelarla entera.
    entera = obra / "entera.txt"
    entera.write_text("toda la grabación\n", encoding="utf-8") if solo is None else entera.unlink(missing_ok=True)
    if solo is not None:
        for s, cuantos in cortes:
            t = s.with_name("_" + s.name)
            ff("-c:v", "libvpx-vp9", "-i", str(s), "-vf", f"tpad=stop_mode=clone:stop={cuantos - 1}", "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "24", "-auto-alt-ref", "0", "-cpu-used", "6", str(t))
            t.replace(s)


X264 = ["-c:v", "libx264", "-crf", "15", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-g", "30", "-color_range", "tv", "-colorspace", "bt709",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-video_track_timescale", "15360"]


def ff(*args: str) -> None:
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *args], check=True)


def cuadros(destino: Path, segundos: list[float], salida: Path, aspecto: str = "") -> None:
    """Cuadros sueltos del proyecto, en una hoja: sin voz de un servicio, sin recortar y sin renderizar el video."""
    cual = destino.name.split("-")[0]
    m = json.loads((destino / "momentos.json").read_text(encoding="utf-8"))
    if aspecto:
        m["aspecto"] = aspecto
        (destino / "momentos.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.chdir(destino)
    for d in ("components", "scripts"):
        sys.path.insert(0, str(DOC / d))
    if not (destino / "work/persona/entera.txt").exists():
        camara(destino, cual, [round(s * FPS) for s in segundos])
    armar(destino)
    subprocess.run(["node", str(DOC / "scripts/cuadros.mjs"), "--t", ",".join(map(str, segundos)), "--escala", "0.5"], check=True, cwd=destino)
    from PIL import Image
    ims = [Image.open(f) for f in sorted((destino / "revision/cuadros").glob("*.jpg"))]
    w, h = ims[0].size
    cols = 6 if h > w else 3
    hoja = Image.new("RGB", (cols * w, -(-len(ims) // cols) * h))
    for k, im in enumerate(ims):
        hoja.paste(im, (k % cols * w, k // cols * h))
    hoja.save(salida, quality=90)
    print(f"✓ {salida}")


def armar(destino: Path) -> dict:
    """Lo mismo que hace hacer.py hasta la edición (material, recortes ya puestos, director), sin renderizar."""
    import director
    import material
    import miradas
    m = json.loads((destino / "momentos.json").read_text(encoding="utf-8"))
    words = director.despegar(json.loads((destino / "work/tx/words.json").read_text(encoding="utf-8")))
    p = director.plan(m, words)
    if p["errores"]:
        sys.exit("✗ " + "\n  ".join(p["errores"]))
    with Servidor():
        hecho, mal = material.traer(destino, p["material"], p["duras"], miradas.DE.get(m.get("aspecto")))
    if mal:
        sys.exit("✗ " + "\n  ".join(mal))
    cam = (destino / "public/assets/media/cam_raw.mp4").stat().st_mtime_ns
    for x in p["momentos"]:
        if x.get("recorte"):
            desde = director.mega_en(x) if x.get("mega") and x.get("forma") != "mundo" else x["t0"]
            f = f"assets/media/recorte-{hashlib.sha1(f'{desde:.3f}-{x['t1'] - desde:.3f}-{cam}'.encode()).hexdigest()[:10]}.webm"
            if (destino / "public" / f).exists():
                x["recorte_archivo"] = f
    import plantilla
    plantilla.al_dia(destino, DOC, "Documental.tsx")
    return director.armar(m, words, hecho, p)


def hacer(destino: Path, args: list[str]) -> None:
    """hacer.py de verdad, con la cámara modelada y la transcripción que ya se sabe."""
    os.chdir(destino)
    for d in ("components", "scripts"):
        sys.path.insert(0, str(DOC / d))
    if not (destino / "work/persona/entera.txt").exists() or "--camara" in args:
        camara(destino, destino.name.split("-")[0])
    # La voz son sílabas sin palabras: volver a transcribir el video terminado no diría nada (y bajaría un modelo).
    correr = subprocess.run

    def sin_oido(orden, *a, **k):
        if "--comparar" in orden:
            return subprocess.CompletedProcess(orden, 0, "voz sintética: no se vuelve a transcribir\n", "")
        return correr(orden, *a, **k)

    subprocess.run = sin_oido
    sys.argv = ["hacer.py", *(a for a in args if a != "--camara")]
    with Servidor():
        runpy.run_path(str(DOC / "scripts" / "hacer.py"), run_name="__main__")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) < 2 or sys.argv[1].startswith("--"):
        sys.exit(__doc__)
    carpeta = Path(sys.argv[1]).resolve()
    cuales = [x for x in sys.argv[2:] if x in QUIEN] or list(QUIEN)
    op = lambda n, d="": sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
    if "--archivo" in sys.argv:
        for c in cuales:
            archivo(carpeta, c)
    elif "--hacer" in sys.argv:
        hacer(carpeta, sys.argv[sys.argv.index("--hacer") + 1:])
    elif "--cuadros" in sys.argv:
        k = sys.argv.index("--cuadros")
        if any(x in QUIEN for x in sys.argv[2:]):  # con su nombre, se crea si no está
            nombre = f"{cuales[0]}-{op('--formato', 'vertical')}"
            carpeta = carpeta / nombre if (carpeta / nombre).exists() else poner(carpeta, cuales[0], op("--formato", "vertical"))
        cuadros(carpeta, [float(s) for s in sys.argv[k + 1].split(",")], Path(sys.argv[k + 2]).resolve(), op("--aspecto"))
    else:
        for c in cuales:
            for f in [op("--formato")] if op("--formato") else ("vertical", "horizontal"):
                print(f"✓ {poner(carpeta, c, f)}", flush=True)
