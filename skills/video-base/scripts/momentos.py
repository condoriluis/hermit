"""
El motor común de los estilos que se hacen con `momentos.json` (el explicativo, el documental…): el agente escribe qué
se ve en cada palabra y el `hacer.py` de su estilo hace todo lo demás de fondo. Aquí está lo que esos `hacer.py`
comparten; el contrato entero, en MOTOR.md de video-base.

    import sys; sys.path.insert(0, "<base>/scripts")
    from momentos import Reloj, anclar, busca, hoja, leer, normal, palabras_de, parar, tiras, pares

Solo la biblioteca estándar y FFmpeg: corre con el `python` del sistema y con el de Hermit.
"""

import atexit
import json
import re
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
import cancelar  # noqa: E402
from disco import guardar_json  # noqa: E402
from numeros import con_punto, unidades  # noqa: E402


def normal(s: str) -> str:
    """Una palabra como se compara: minúsculas, sin acentos, tildes ni signos («Niñez,» es «ninez»; se quedan % y $)."""
    s = unicodedata.normalize("NFD", s.lower())
    return re.sub(r"[^a-z0-9%$]", "", "".join(c for c in s if unicodedata.category(c) != "Mn"))


def palabras_de(texto: str) -> list[str]:
    return [w for w in (normal(p) for p in texto.split()) if w]


def titulo_portada(texto) -> str:
    """
    El título de la portada en una línea: sin saltos, sin comillas de más y sin punto o coma final («Tu idea.» es
    «Tu idea»). Lo escribe el agente en `portada_titulo` de momentos.json (2 a 5 palabras, la promesa del gancho);
    el titular, el gancho de El Diff y el título del guion pasan por aquí igual.
    """
    t = " ".join(str(texto or "").split())
    return re.sub(r"[.,;:]+$", "", t.strip("«»\"'“”‘’ ")).strip()


# Un texto bien escrito en UTF-8 jamás trae estas parejas: son bytes UTF-8 leídos como si fueran cp1252/latin-1
# («reuniÃ³n», «Â¿», «â€™»). La primera mitad es un byte guía (C2–F4) que en español no existe como letra —se
# excluyen á é í ó ú ñ ü y las mayúsculas Á É Í Ó Ú Ñ Ü— y la segunda, lo que ese byte siguiente se vuelve al
# leerlo como cp1252 o latin-1 (U+0080–U+009F de latin-1, U+00A0–U+00BF o la puntuación del 0x80–0x9F de cp1252).
_ROTO = re.compile(
    "[ÂÃÄ-ÈÊ-ÌÎ-ÏÐÒÔ-ÙÛÝ-ß"
    "àâ-èê-ïðòô]"
    "[- -¿ŒœŠšŸŽžƒˆ˜"
    "–-„†-•…‰‹›€™]"
)


def roto(s: str) -> str | None:
    """La primera secuencia de codificación rota de un texto («Ã³», «â€”»), o None si está limpio."""
    m = _ROTO.search(s)
    return m.group(0) if m else None


def mojibake(datos, ruta: str = "") -> list[tuple[str, str]]:
    """Las cadenas de un JSON con codificación rota: (dónde está en el archivo, el fragmento)."""
    malas: list[tuple[str, str]] = []
    if isinstance(datos, str):
        if f := roto(datos):
            malas.append((ruta or "texto", f))
    elif isinstance(datos, dict):
        for k, v in datos.items():
            malas += mojibake(v, f"{ruta}.{k}" if ruta else str(k))
    elif isinstance(datos, list):
        for i, v in enumerate(datos):
            malas += mojibake(v, f"{ruta}[{i}]")
    return malas


def errores_mojibake(datos, de: str = "momentos.json") -> list[str]:
    """Los ✗ de codificación rota, listos para `parar`: se rechazan en --revisa, antes de gastar voz y render."""
    return [f"{de} → {donde}: «{f}» salió con la codificación rota (UTF-8 leído como latin-1/cp1252): "
            "reescríbelo bien en UTF-8" for donde, f in mojibake(datos)]


def busca(lista: list[str], frase: str, vez: int = 1, desde: int = 0) -> int:
    """Dónde empieza `frase` (la vez `vez`, contando desde `desde`) en la lista de palabras ya normalizadas, o -1. Una cifra
    se encuentra también si en un lado va con letras y en el otro con números («74» y «setenta y cuatro»)."""
    b = palabras_de(frase)
    if not b:
        return -1
    vistas = 0
    for i in range(desde, len(lista) - len(b) + 1):
        if lista[i:i + len(b)] == b:
            vistas += 1
            if vistas == vez:
                return i
    return _busca_cifra(lista[desde:], frase, vez, desde)


def _busca_cifra(lista: list[str], frase: str, vez: int, desde: int) -> int:
    # Ya normalizado, «4.5» es «45» y «25,000» es «25000»: la cifra con letras se compara por sus dígitos. Un millón va aparte,
    # que «4.5 millones» es «45 millones».
    def clave(q):
        if not isinstance(q, tuple):
            return q
        escala = 10**6 if q[1] >= 10**6 else 1
        return re.sub(r"\D", "", f"{q[1] / escala:.10g}"), escala, q[2]

    for idioma in ("es-419", "en"):
        b = [clave(q) for *_, q in unidades(frase.split(), idioma) if q]
        if not any(isinstance(q, tuple) for q in b):
            continue
        van = [(i, clave(q)) for i, _, q in unidades(lista, idioma) if q]
        vistas = 0
        for k in range(len(van) - len(b) + 1):
            if [q for _, q in van[k:k + len(b)]] == b:
                vistas += 1
                if vistas == vez:
                    return desde + van[k][0]
    return -1


def anclar(momentos: list[dict], dichas: list[str], donde: str) -> tuple[list[int], list[str]]:
    """
    En qué palabra de lo dicho cae cada momento (su `palabra`, de una a tres seguidas), y lo que falla: una que no se
    dice o un momento antes que el anterior. Sin `vez`, es la primera vez que se dice después del momento anterior (lo
    que casi siempre se quiere: «que el» se dice tres veces y toca la que sigue); con `vez`, esa vez contando desde el
    principio. `donde` es de dónde salen las palabras («el guion», «la voz», «la grabación»). El índice es -1 si falla.
    """
    indices, errores, antes = [], [], -1
    for k, mo in enumerate(momentos):
        que = f"momento {k + 1} («{mo.get('palabra', '')}»)"
        frase = str(mo.get("palabra", ""))
        if mo.get("vez"):
            vez = int(mo["vez"])
            i = busca(dichas, frase, vez)
        else:
            vez = 1
            i = busca(dichas, frase, 1, antes + 1)
        if i < 0 and busca(dichas, frase) < 0:
            errores.append(f"{que}: {donde} no dice «{frase}»")
        elif i < 0 or i <= antes:
            errores.append(f"{que}: va antes que el momento anterior en {donde} (o en la misma palabra)"
                           + (f": no se dice {vez} veces" if i < 0 and vez > 1 else "") + ": ordénalos como se dicen")
            i = -1
        antes = max(antes, i)
        indices.append(i)
    return indices, errores


def leer(raiz: Path, nombre: str = "momentos.json") -> dict:
    """momentos.json de la raíz del proyecto; si no está o no es JSON, para diciendo qué pasa. Sus decimales, con punto:
    es lo que se ve en la pantalla."""
    archivo = raiz / nombre
    if not archivo.exists():
        sys.exit(f"✗ Falta {nombre} en la raíz del proyecto ({raiz}).")
    try:
        return con_punto(json.loads(archivo.read_text(encoding="utf-8")))
    except json.JSONDecodeError as e:
        sys.exit(f"✗ {nombre} no es JSON: {e}")


def parar(errores: list[str], de: str = "momentos.json") -> None:
    """Todo lo que falla, de una vez: cada ✗ suelto le cuesta al agente una vuelta entera."""
    if errores:
        sys.exit(f"✗ {de}:\n  " + "\n  ".join(errores))


def guardar(archivo: Path, datos) -> None:
    """`guardar_json` de disco.py, creando la carpeta si falta: el estudio relee el JSON en cuanto cambia."""
    archivo.parent.mkdir(parents=True, exist_ok=True)
    guardar_json(archivo, datos)


def opcion(args: list[str], nombre: str) -> str | None:
    """El valor que sigue a `nombre` en `args`, que se queda sin los dos; None si no viene."""
    if nombre not in args:
        return None
    i = args.index(nombre)
    if i + 1 >= len(args) or args[i + 1].startswith("--"):
        sys.exit(f"✗ {nombre} lleva su valor")
    valor = args[i + 1]
    del args[i:i + 2]
    return valor


def con_imagenes(raiz: Path, pedido: str | None) -> str:
    """
    Con qué se genera la portada de este video: lo de la línea `Imágenes:` del mensaje, que llega a `hacer.py` con
    `--imagenes chatgpt`, `gemini` o `"<modelo de Flow>"` (`pedido`) y se queda apuntado en `portada/imagenes.json`
    para las corridas que sigan sin él. Vacío si el usuario no eligió con qué: el estilo pone su portada de respaldo.
    """
    apunte = raiz / "portada" / "imagenes.json"
    if pedido is not None:
        con = pedido.strip()
        con = {"chatgpt": "chatgpt", "codex": "chatgpt", "gemini": "gemini"}.get(con.lower(), con)
        guardar(apunte, {"con": con})
        return con
    try:
        return json.loads(apunte.read_text(encoding="utf-8")).get("con") or ""
    except (OSError, ValueError):
        return ""


def _decir(texto: str) -> None:
    print("  " + texto, flush=True)


def idioma_portada(pedido: str) -> str:
    """Cómo se dice en el pedido de la portada el idioma de su título; con uno que no hay, para y dice qué escribir."""
    idiomas = {"es-419": "Spanish", "en": "English"}
    if pedido not in idiomas:
        sys.exit(f"✗ El idioma de la portada es {json.dumps(pedido, ensure_ascii=False)}: escribe \"en\" (inglés) o \"es-419\" "
                 "(español), o quítalo: sin él va en español.")
    return idiomas[pedido]


def pedir_portada(raiz: Path, con: str, titulo: str, estilo: str, que: str, refs: list[Path] | tuple = (),
                  horizontal: bool = False, decir=None, idioma: str = "es-419") -> subprocess.Popen | None:
    """
    La portada con IA de todo estilo, de fondo desde ya (portada_ia.py), con lo que el usuario eligió en «Imágenes»
    (`con`: `chatgpt`, `gemini` o un modelo de Flow; vacío, nada). No mira el video, que aún no existe: va del `titulo` (de dos a
    cinco palabras), de cómo se ve el estilo (`estilo`, en inglés: su mundo, sus colores, su letra), de lo que cuenta
    este video (`que`) y de las imágenes de referencia que ya haya (`refs`: el personaje, el protagonista, una foto).
    El título va en el `idioma` de la pieza, `es-419` o `en`: lo lee el estilo y lo pasa.
    Queda en `portada/ia.png`, a 1080×1920 o a 1280×720 con `horizontal`; se recoge con `esperar_portada`.
    """
    idioma_portada(idioma)
    titulo = re.sub(r"[.,;:]+$", "", " ".join(titulo.split()))
    if not con or not titulo:
        return None
    decir = decir or _decir
    salida = raiz / "portada" / "ia.png"
    salida.parent.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, "-B", "-X", "utf8", str(Path(__file__).with_name("portada_ia.py")), con, str(salida),
           "--titulo", titulo, "--estilo", estilo, "--que", que, "--idioma", idioma,
           *[x for r in refs if Path(r).is_file() for x in ("--ref", str(r))], *(["--horizontal"] if horizontal else [])]
    log = open(salida.parent / "ia.log", "w", encoding="utf-8")
    decir(f"portada con IA ({ {'chatgpt': 'ChatGPT', 'gemini': 'Gemini'}.get(con, 'Flow, ' + con) }), de fondo mientras se hace el video")
    return subprocess.Popen(cmd, cwd=raiz, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)


def esperar_portada(raiz: Path, proceso: subprocess.Popen | None, desde: float, respaldo: str, tope: float = 90,
                    decir=None) -> Path | None:
    """
    La portada con IA que pidió `pedir_portada`, si llegó: se espera `tope` segundos como mucho (casi siempre ya está:
    tarda de 30 a 90 s, y el video, más). Si no llegó o falló, None, y dice por qué y que va `respaldo` («la del cuadro
    del titular»). `desde` es cuándo arrancó este `hacer.py`: una de antes que no cambió no gastó nada nuevo.
    """
    if not proceso:
        return None
    decir = decir or _decir
    salida, estado = raiz / "portada" / "ia.png", raiz / "portada" / "ia.png.json"
    hasta = time.time() + tope
    leido: dict = {}
    while time.time() < hasta:
        if proceso.poll() is not None:
            try:
                leido = json.loads(estado.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                leido = {}
            # Si otro hacer.py ya la estaba generando, este sale al momento: se espera a aquel por su estado.
            if leido.get("estado") != "generando":
                break
        time.sleep(1)
    else:
        # No se mata: si llega, queda en portada/ia.png, y otro hacer.py la toma sin pedirla otra vez.
        decir(f"la portada con IA no llegó en {tope:.0f} s: va {respaldo} (si llega, queda en portada/ia.png)")
        return None
    if leido.get("estado") == "lista" and salida.exists():
        if leido.get("hecha", 0) < desde:
            decir(f"portada con IA: la de antes, que no cambió (nada nuevo gastado; aquella: {leido.get('gasto', '?')})")
        else:
            decir(f"portada con IA lista en {leido.get('segundos', '?')} s, mientras se hacía el video. Gastó: {leido.get('gasto', '?')}")
        return salida
    decir(f"la portada con IA no salió ({leido.get('por') or 'mira portada/ia.log'}): va {respaldo}")
    return None


class Reloj:
    """
    Los pasos de un `hacer.py`, con su segundo: los dice («[  12 s] render…») y, al salir, deja cuánto tardó cada uno
    en `revision/tiempos.json`, acabe bien o en ✗: los minutos de máquina de un video, sin leer la transcripción del
    agente.
    """

    def __init__(self, raiz: Path):
        self.raiz, self.inicio, self.pasos, self.video = raiz, time.time(), [], None
        cancelar.proyecto(raiz)
        atexit.register(self._cerrar)

    def paso(self, texto: str) -> None:
        ahora = time.time() - self.inicio
        if self.pasos:
            self.pasos[-1]["s"] = round(ahora - self.pasos[-1]["en"], 1)
        self.pasos.append({"paso": texto.split("\n")[0][:80], "en": round(ahora, 1)})
        print(f"[{ahora:5.0f} s] {texto}", flush=True)

    def nota(self, clave: str, valor) -> None:
        """Algo que decir del paso que corre (que esperó a la GPU de otro video, por ejemplo): va a `tiempos.json`."""
        if self.pasos:
            self.pasos[-1][clave] = valor

    def listo(self, video: Path, mira: list[Path]) -> None:
        """La última línea de todo `hacer.py`: «✓ listo» es lo que busca `npm run medir-videos`."""
        self.video = video
        self.paso(f"✓ listo: {video}\n  Mira " + " y ".join(str(m) for m in mira) + ".")

    def _cerrar(self) -> None:
        if not self.pasos:
            return
        total = time.time() - self.inicio
        self.pasos[-1].setdefault("s", round(total - self.pasos[-1]["en"], 1))
        try:
            guardar(self.raiz / "revision" / "tiempos.json",
                    {"total": round(total, 1), "listo": bool(self.video), "video": str(self.video) if self.video else None,
                     "pasos": self.pasos})
        except OSError:
            pass


def duracion(video: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)],
                       capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def hoja(video: Path, salida: Path, cada: float = 1.5, columnas: int = 6, ancho: int = 300) -> Path:
    """Un cuadro cada `cada` segundos en una sola imagen: lo que el agente mira al terminar, de un vistazo."""
    salida.parent.mkdir(parents=True, exist_ok=True)
    filas = max(1, -(-int(duracion(video) / cada) // columnas))
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{cada / 2:.2f}", "-i", str(video), "-vf",
                    f"fps=1/{cada},scale={ancho}:-1,tile={columnas}x{filas}:padding=4", "-frames:v", "1", str(salida)], check=True)
    return salida


def tiras(video: Path, carpeta: Path, fps: float = 2, columnas: int = 8, filas: int = 4, ancho: int = 240) -> list[Path]:
    """
    Para juzgar un video: los cuadros seguidos, a `fps` por segundo, en tiras `tira-N.jpg` con su segundo en cada uno.
    Con uno cada 1,5 s el movimiento no se ve, y sin él no se puede juzgar si entretiene.
    """
    carpeta.mkdir(parents=True, exist_ok=True)
    for vieja in carpeta.glob("tira-*.jpg"):
        vieja.unlink()
    rotulo = (f"drawtext=text='%{{pts\\:hms}}':x=6:y=6:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6,"
              if sys.platform != "win32" else
              "drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='%{pts\\:hms}':x=6:y=6:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6,")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(video), "-vf",
                    f"fps={fps},scale={ancho}:-2,{rotulo}tile={columnas}x{filas}:padding=3", "-q:v", "4",
                    str(carpeta / "tira-%d.jpg")], check=True)
    return sorted(carpeta.glob("tira-*.jpg"), key=lambda p: int(p.stem.split("-")[1]))


def pares(a: Path, b: Path, carpeta: Path, cada: float = 2, columnas: int = 4, ancho: int = 240) -> list[Path]:
    """El antes (izquierda) y el después (derecha) lado a lado, en los mismos segundos: `<carpeta>/par-N.jpg`."""
    carpeta.mkdir(parents=True, exist_ok=True)
    for viejo in carpeta.glob("par-*.jpg"):
        viejo.unlink()
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(a), "-i", str(b), "-filter_complex",
                    f"[0:v]fps=1/{cada},scale={ancho}:-2[a];[1:v]fps=1/{cada},scale={ancho}:-2[b];"
                    f"[a][b]hstack=inputs=2:shortest=1,pad=iw+12:ih+12:6:6:white,tile={columnas}x3:padding=3",
                    "-q:v", "4", str(carpeta / "par-%d.jpg")], check=True)
    return sorted(carpeta.glob("par-*.jpg"), key=lambda p: int(p.stem.split("-")[1]))


def texto_guion(raiz: Path) -> str:
    """Lo que se dice en `guion.md`, sin títulos ni las líneas en negrita (textos en pantalla, no narración)."""
    lineas = []
    for l in (raiz / "guion.md").read_text(encoding="utf-8-sig").splitlines():
        s = l.strip()
        if not s or s.startswith("#") or s.startswith("**") or s.lower().startswith("corte de datos"):
            continue
        lineas.append(s)
    return " ".join(lineas)


def palabras_tiempo(segmentos: list[dict], offset: float) -> list[tuple[float, float, str]]:
    """Cada palabra con su tiempo: dentro del segmento se reparte por lo largo de cada una."""
    salida = []
    for s in segmentos:
        palabras = [p for p in re.findall(r"\S+", s.get("text", "")) if p.strip()]
        if not palabras:
            continue
        peso = [len(re.sub(r"[^\wáéíóúñü]", "", p.lower())) or 1 for p in palabras]
        total = sum(peso)
        t = s["start"] + offset
        for p, w in zip(palabras, peso):
            fin = t + (s["end"] - s["start"]) * w / total
            salida.append((t, fin, p))
            t = fin
    return salida


def segmentos_de(voz: Path, cache: Path, transcribir, reloj: Reloj | None = None) -> list[dict]:
    """
    Los segmentos de la voz: los de `cache` si es más nueva que ella, o los de `transcribir` (el de hermit.py), que quedan
    en `cache`. Una caché dañada, de una escritura que se cortó, se hace otra vez.
    """
    segmentos = None
    if cache.exists() and cache.stat().st_mtime >= voz.stat().st_mtime:
        try:
            segmentos = json.loads(cache.read_text(encoding="utf-8"))
            if reloj:
                reloj.nota("transcripcion", "la de antes, la voz no cambió")
        except ValueError:
            print("  la transcripción de antes está dañada: se hace otra vez", flush=True)
    if segmentos is None:
        segmentos = transcribir(voz).get("segmentos", [])
        guardar_json(cache, segmentos, salto=False)
    return segmentos


def tiempos_de_escenas(escenas: list[dict], segmentos: list[dict], total: float, de: str = "escenas.json") -> list[dict]:
    """
    El segundo en que entra cada escena, según lo que la voz dijo de verdad: las palabras de la transcripción
    reparten el tiempo de su segmento (lo mismo que hacen los subtítulos), y `anclar` ubica cada `palabra`.
    La primera escena entra en 0; cada siguiente, en la palabra que la voz dijo. Sale con `t0`/`t1` puestos.
    """
    dichas, tiempos = [], []
    for s in segmentos:
        ws = palabras_de(s.get("text", ""))
        n = len(ws)
        if not n:
            continue
        paso_seg = (s["end"] - s["start"]) / n
        for j, w in enumerate(ws):
            dichas.append(w)
            tiempos.append(s["start"] + paso_seg * j)
    indices, errores = anclar(escenas, dichas, "la voz")
    if errores:
        sys.exit(f"✗ {de}:\n  " + "\n  ".join(errores)
                 + "\n  La voz dijo: " + " ".join(dichas)[:400])
    salida = []
    for k, e in enumerate(escenas):
        t0 = 0.0 if k == 0 else min(max(tiempos[indices[k]], 0.0), total)
        salida.append({**e, "t0": t0})
    for k, e in enumerate(salida):
        e["t1"] = salida[k + 1]["t0"] if k + 1 < len(salida) else total
        if e["t1"] - e["t0"] < 0.3:
            e["t1"] = e["t0"] + 0.3
    return salida
