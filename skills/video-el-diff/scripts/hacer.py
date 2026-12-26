"""
El episodio entero en un comando, de fondo: de guion.md y momentos.json (lo único que escribe el agente) a
out/el-diff-final.mp4 con su portada y su hoja para mirarlo. Es el motor de MOTOR.md de video-base, con el director de
El Diff (director.py).

    python -B -X utf8 <skill>/scripts/hacer.py --revisa [--dura <min>]      solo revisa momentos.json (un segundo)
    python -B -X utf8 <skill>/scripts/hacer.py --studio <Voz> [--dura <min>]  con la voz de la línea `Voz:`
    python -B -X utf8 <skill>/scripts/hacer.py --audio <archivo>             con la que grabó el usuario
    python -B -X utf8 <skill>/scripts/hacer.py --sin-voz                     el material y las escenas, mientras llega la voz
    python -B -X utf8 <skill>/scripts/hacer.py --solo-voz --studio <Voz>     solo la voz, en cuanto el guion está cerrado
    python -B -X utf8 <skill>/scripts/hacer.py                               otra vez, con la voz que ya hay
    … --imagenes <con>                                                     la portada con IA: `chatgpt`, `gemini` o el modelo de Flow de la línea `Imágenes:`
    … --otra-vez                                                           un segundo render, solo si el usuario pidió un cambio

`--dura`: los minutos que pidieron. Si el guion se pasa o se queda corto más del 10 %, lo dice antes de pagar la voz.

Desde la raíz del episodio. En orden, y para diciendo todo lo que hay que arreglar:
1. Comprueba momentos.json contra guion.md (director.py): cada palabra, cada fuente, el ritmo, los rótulos, la prueba, de
   quién es cada clip, imagen y meme (origen.py) y cada dato con su cita (verificar.py).
2. A la vez: las capturas de cada cita (capturar.mjs), los recortes de las personas, el metraje y las fotos (lo que ya
   está en la carpeta del noticiero no se baja otra vez), y la voz, que solo se pide si el guion cambió.
3. El director escribe guion.json; los créditos para la descripción (creditos.md); la línea de tiempo (adaptar.py), con la
   que se miden otra vez los límites de lo ajeno, la música y la vista en vivo del estudio.
4. Lo que se mide sin renderizar (reglas.mjs): lo dice, y lo que es de acomodo lo arregla el director.
5. La portada, la declaración de la línea de tiempo para el Editor (src/edicion.json: escenas, audio y, de solo
   lectura, lo de encima y los subtítulos) y el render (final.py), una sola vez. La portada es la generada con IA si
   el usuario eligió con qué en «Imágenes», y si no, la del gancho sobre un cuadro del episodio.
"""

import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from html import escape
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "scripts"))
import declaracion  # noqa: E402  (de video-base: las capas en la forma del contrato, escritas de una vez)
import director  # noqa: E402
import hermit  # noqa: E402,F401 — dice qué paquete falta
import memes  # noqa: E402
import origen  # noqa: E402
from momentos import Reloj, con_imagenes, esperar_portada, guardar, hoja, palabras_de, parar, pedir_portada, titulo_portada  # noqa: E402
from pistas import a_public  # noqa: E402

RAIZ = Path.cwd()
PY = [sys.executable, "-B", "-X", "utf8"]
POR_MINUTO = 180  # las palabras por minuto de largo.py
# La carpeta del noticiero (donde vive marca.json): lo que ya se bajó para un episodio sirve en los siguientes.
RECORTES = RAIZ.parent / "recortes"
METRAJE = RAIZ.parent / "metraje"


def correr(cmd: list[str], **kw) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=RAIZ, capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)


def cola(r: subprocess.CompletedProcess, n: int = 1500) -> str:
    return (r.stdout + r.stderr).strip()[-n:]


# --- el material, a la vez -------------------------------------------------------------------------------------------


# La columna mide lo que una captura para el celular (400 px a escala 3), venga la ventana del ancho que venga: a 660 px
# el recorte salía de 2,076 px y la letra, de 12 px en el video (la corrida larga del eval).
LECTOR = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
body{{margin:0;background:#fff;color:#15171a}} main{{max-width:368px;margin:0 auto;padding:26px 16px 48px;font:17px/1.5 Georgia,'Times New Roman',serif}}
.sitio{{font:700 12px/1 'Segoe UI',Arial,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:#6b7280;margin-bottom:12px}}
h1{{font:800 25px/1.15 'Segoe UI',Arial,sans-serif;margin:0 0 18px}} p{{margin:0 0 15px}}
</style></head><body><main><article><div class="sitio">{sitio}</div><h1>{titulo}</h1>{parrafos}</article></main></body></html>"""


def vista_de_lectura(url: str, nombre: str) -> str | None:
    """
    Una página que no se deja capturar (un muro, un tope de tiempo), con su texto ya leído (fuentes/textos/): ese texto
    en una hoja limpia, con su sitio y su título, que sí se captura y sin red. Devuelve su URL de archivo, o None si la
    página no se leyó. El 10 de noviembre, theverge.com tardó más de 120 s y tumbó el episodio entero.
    """
    import html
    from urllib.parse import urlsplit

    from verificar import clave, textos
    archivo = textos().get(clave(url))
    if not archivo or not archivo.exists():
        return None
    cabeza, _, cuerpo = archivo.read_text(encoding="utf-8").partition("\n---\n")
    titulo = next((l[8:].strip() for l in cabeza.splitlines() if l.startswith("Título:")), "")
    fecha = next((l[10:].strip()[:10] for l in cabeza.splitlines() if l.startswith("Publicado:")), "")
    # Un párrafo por renglón del texto: lo leído del radar llega sin renglones en blanco, y un artículo en un solo
    # párrafo se recortaba entero, con letra de 12 px (la corrida larga del eval).
    parrafos = [x.strip() for x in cuerpo.splitlines() if x.strip() and x.strip() != titulo]
    hoja = RAIZ / "fuentes" / "paginas" / f"{nombre}-lectura.html"
    hoja.parent.mkdir(parents=True, exist_ok=True)
    hoja.write_text(LECTOR.format(sitio=html.escape(urlsplit(url).netloc.removeprefix("www.") + (f" · {fecha}" if fecha[:2] == "20" else "")),
                                  titulo=html.escape(titulo), parrafos="".join(f"<p>{html.escape(x)}</p>" for x in parrafos)), encoding="utf-8")
    return hoja.resolve().as_uri()


def capturar(lista: list[dict]) -> tuple[list[str], list[str]]:
    """capturar.mjs sobre una lista: las URL que no se dejaron (ERROR o VACÍA) y las citas que no están en su página."""
    guardar(RAIZ / "fuentes" / "capturas.json", lista)
    # Ocho Edge a la vez y 40 s de tope: en la tercera corrida larga las capturas fueron 131 de los 299 s de la máquina.
    r = correr(["node", str(SKILL / "scripts" / "capturar.mjs"), "fuentes/capturas.json", "--edges", "8", "--hoja", "revision/capturas.png"],
               env={**os.environ, "CAPTURA_TOPE": "40"})
    lineas = r.stdout.splitlines()
    caidas = [x["url"] for x in lista if any(l.startswith(("ERROR", "VACÍA")) and x["url"] in l for l in lineas)]
    faltas = [l[5:].strip().split(": ", 1)[-1] for l in lineas if l.startswith("FALTA")]
    if r.returncode and not caidas and not faltas and not any(l.startswith(("bien", "AVISO")) for l in lineas):
        faltas.append("capturar.mjs falló: " + cola(r, 600))
    return caidas, faltas


def copia_de(url: str) -> Path:
    """Donde queda la página entera de una URL (MHTML), guardada antes de saber qué se cita de ella."""
    from verificar import clave  # la misma página con o sin barra final, www o `?utm`
    return RAIZ / "fuentes" / "paginas" / f"pre-{hashlib.sha1(clave(url).encode()).hexdigest()[:10]}.mhtml"


def copias() -> None:
    """
    Las páginas de las fichas (fuentes/fichas/citas.json: de dónde sale cada dato del guion), guardadas enteras mientras
    se hace la voz y se escriben los momentos. Con la copia, cada captura es un recorte sin red, de unos 2 s; sin ella,
    abrir las páginas después de escribir los momentos eran 131 de los 299 s de la máquina (tercera corrida larga).
    """
    fichas = RAIZ / "fuentes" / "fichas" / "citas.json"
    urls = sorted({f["url"] for f in json.loads(fichas.read_text(encoding="utf8")) if str(f.get("url") or "").startswith("http")}) if fichas.exists() else []
    lista = [{"url": u, "png": f"fuentes/paginas/pre/{copia_de(u).stem}.png"} for u in urls if not copia_de(u).exists()]
    if not lista:
        return
    guardar(RAIZ / "fuentes" / "copias.json", lista)
    copiando = RAIZ / "fuentes" / "paginas" / "copiando"  # quien llegue a capturar espera a que acaben, y no abre las mismas
    copiando.parent.mkdir(parents=True, exist_ok=True)
    copiando.write_text("")
    try:
        correr(["node", str(SKILL / "scripts" / "capturar.mjs"), "fuentes/copias.json", "--edges", "8"], env={**os.environ, "CAPTURA_TOPE": "40"})
    finally:
        copiando.unlink(missing_ok=True)
    print(f"  copias: {sum(copia_de(x['url']).exists() for x in lista)} de {len(lista)} páginas guardadas", flush=True)


def capturas(m: dict) -> list[str]:
    """
    Las capturas que faltan, todas a la vez. Lo que la página viva no dio (no cargó a tiempo, un muro, o ya no trae la
    cita tal cual: un artículo que se editó), en una segunda vuelta desde su texto ya leído, que es contra el que
    `--revisa` comprobó la cita. Así una cita que pasó la revisión no tumba el episodio después de pagar la voz.
    """
    hecha = lambda png: (RAIZ / "fuentes" / "material" / png).exists()
    errores: list[str] = []
    copiando = RAIZ / "fuentes" / "paginas" / "copiando"
    while copiando.exists() and time.time() - copiando.stat().st_mtime < 90:
        time.sleep(0.5)
    for vuelta in (1, 2):
        faltan = director.lista_capturas(m, hecha)
        if not faltan:
            break
        nombres = {a: b for x in faltan for a, b in x.pop("nombres").items()}
        if vuelta == 2:
            leidas = []
            for x in faltan:
                hoja = vista_de_lectura(x["url"], Path(x["png"]).stem.rstrip("-"))
                if hoja:
                    leidas.append({**x, "url": hoja, "ancho": 400})
                    print(f"  aviso: {x['url']} no se dejó capturar: va su texto en una vista de lectura", flush=True)
                else:
                    errores.append(f"{x['url']} no se dejó capturar y no está leída (leer.mjs): usa otra fuente del mismo dato")
            faltan = leidas
            if not faltan:
                break
        else:
            # De la copia que se guardó mientras se hacía la voz, si está: sin red.
            faltan = [{**x, "url": str(copia_de(x["url"])), **({"ancho": 380} if re.search(r"(?:x|twitter)\.com/[^/]+/status/", x["url"]) else {})}
                      if copia_de(x["url"]).exists() else x for x in faltan]
        caidas, faltas = capturar(faltan)
        if vuelta == 2:
            errores += [f"{f}: copia la cita tal cual está en la página (fuentes/textos/) o quítala" for f in faltas]
            errores += [f"{u} no se pudo capturar ni desde su texto: usa otra fuente del mismo dato" for u in caidas]
        # Cada recorte, a su nombre de verdad (el de su cita).
        for sale, final in nombres.items():
            if (RAIZ / sale).exists():
                os.replace(RAIZ / sale, RAIZ / final)
    return errores


def persona(nombre: str, datos: dict) -> str | None:
    """Su recorte: el de la carpeta del noticiero o, si no está, la primera foto de Wikimedia Commons, recortada."""
    destino = RAIZ / "public" / "recortes" / f"{nombre}.png"
    if destino.exists():
        return None
    destino.parent.mkdir(parents=True, exist_ok=True)
    guardado = RECORTES / f"{nombre}.png"
    if guardado.exists():
        shutil.copy2(guardado, destino)
        if de := origen.leer_json(RECORTES / "creditos.json").get(nombre):
            origen.apuntar(RAIZ / origen.APUNTE, nombre, de, "personas")
        return None
    carpeta = RAIZ / "fuentes" / "material" / "personas" / nombre
    de: dict = {}
    foto = datos.get("foto")
    if foto and Path(foto).exists():
        elegida = Path(foto)
    else:
        r = correr(PY + [str(SKILL / "scripts" / "imagen.py"), datos.get("busca") or datos.get("nombre") or nombre, str(carpeta), "3"])
        fotos = sorted(carpeta.glob("*.jpg"))
        if r.returncode or not fotos:
            return f"personas.{nombre}: no hay foto libre de «{datos.get('busca') or datos.get('nombre') or nombre}» en Commons; pon `busca` con su nombre exacto en inglés, `foto` con un archivo, o quítala"
        elegida = fotos[0]
        fichas = json.loads((carpeta / "creditos.json").read_text(encoding="utf-8")) if (carpeta / "creditos.json").exists() else []
        ficha = next((f for f in fichas if f.get("archivo") == elegida.name), {})
        de = {k: v for k, v in {"autor": origen.limpio(ficha.get("autor")), "licencia": ficha.get("licencia"), "pagina": ficha.get("url")}.items() if v}
    r = correr(PY + [str(BASE / "recorte.py"), str(elegida), str(destino)])
    if r.returncode or not destino.exists():
        return f"personas.{nombre}: no se pudo recortar {elegida.name}: {cola(r, 300)}"
    RECORTES.mkdir(exist_ok=True)
    shutil.copy2(destino, guardado)
    if de:
        # De quién es la foto viaja con el recorte: el episodio que lo reuse también lo acredita.
        origen.apuntar(RECORTES / "creditos.json", nombre, de)
        origen.apuntar(RAIZ / origen.APUNTE, nombre, de, "personas")
    return None


def clip(nombre: str, datos: dict) -> str | None:
    """Su metraje: el de la carpeta del noticiero o, si no está, el tramo de `url` de `desde` a `hasta`."""
    if datos.get("archivo"):
        return None if (RAIZ / "public" / datos["archivo"]).exists() else f"clips.{nombre}: no está public/{datos['archivo']}"
    destino = RAIZ / "public" / "videos" / f"{nombre}.mp4"
    if destino.exists():
        return None
    destino.parent.mkdir(parents=True, exist_ok=True)
    guardado = METRAJE / f"{nombre}.mp4"
    if guardado.exists():
        shutil.copy2(guardado, destino)
        return None
    if not datos.get("url") or "desde" not in datos or "hasta" not in datos:
        return f"clips.{nombre}: no está en la carpeta del noticiero ({METRAJE}); dale `url`, `desde` y `hasta` (segundos del original)"
    r = correr(PY + [str(SKILL / "scripts" / "metraje.py"), "bajar", datos["url"], str(datos["desde"]), str(datos["hasta"]), str(destino),
                     *(["--llenar"] if datos.get("llenar") else [])])
    if r.returncode or not destino.exists():
        return f"clips.{nombre}: no se pudo bajar ({cola(r, 300)}); usa otro video del mismo momento o quítalo"
    del_banco = destino.with_suffix(".origen.json")
    de = origen.leer_json(del_banco)
    del_banco.unlink(missing_ok=True)
    if de:
        origen.apuntar(RAIZ / origen.APUNTE, nombre, de, "clips")
        origen.apuntar(RAIZ / origen.APUNTE, datos["url"], de, "bancos")
        if mal := licencia_mal(f"clips.{nombre}", datos["url"], de):
            destino.unlink()
            return mal
    METRAJE.mkdir(exist_ok=True)
    shutil.copy2(destino, guardado)
    # `fuente` no: es un id de este episodio. En otro, el clip dice de qué noticia es, o cuenta como ajeno.
    origen.apuntar(METRAJE / "indice.json", nombre,
                   {**{k: datos[k] for k in ("url", "desde", "hasta", "que", "llenar", "origen", "autor", "licencia") if k in datos}, **de})
    return None


def licencia_mal(que: str, ref: str, de: dict) -> str | None:
    """Lo que el banco dijo de su licencia, si no deja publicarlo en un video editado."""
    if origen.licencia_de_banco(ref, de.get("licencia")):
        return None
    return (f"{que}: «{ref}» no trae una licencia que deje publicarlo editado («{de.get('licencia') or 'sin licencia'}», {de.get('pagina') or ref}): "
            "elige otro de `metraje.py buscar`")


def logo(nombre: str, de: str) -> str | None:
    """
    El logo de una empresa a public/logos/<nombre>.png: el ícono de su sitio (`sitio:<dominio>`), la foto de su cuenta de
    X (`x:<cuenta>`) o una imagen (`https://…`). Lo que ya está en la carpeta del noticiero no se baja otra vez.
    """
    destino = RAIZ / "public" / "logos" / f"{nombre}.png"
    if destino.exists():
        return None
    destino.parent.mkdir(parents=True, exist_ok=True)
    guardado = RAIZ.parent / "logos" / f"{nombre}.png"
    if guardado.exists():
        shutil.copy2(guardado, destino)
        return None
    import io

    from PIL import Image
    de = de or f"sitio:{nombre}.com"
    if de.startswith("http"):
        urls = [de]
    elif de.startswith("sitio:"):
        # El ícono del sitio suele ser de 32 px (bing.com): si sale chico, la foto de su cuenta de X o su logo de Clearbit.
        dominio = de[6:].split("/")[0]
        urls = [f"https://www.google.com/s2/favicons?domain={dominio}&sz=256", f"https://unavatar.io/x/{dominio.split('.')[-2]}?fallback=false",
                f"https://logo.clearbit.com/{dominio}"]
    else:
        urls = [f"https://unavatar.io/x/{de.removeprefix('x:')}?fallback=false"]
    mejor, ultimo = None, ""
    for url in urls:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20) as r:
                im = Image.open(io.BytesIO(r.read())).convert("RGBA")
        except Exception as e:  # noqa: BLE001 — se prueba la siguiente
            ultimo = str(e)
            continue
        if mejor is None or min(im.size) > min(mejor.size):
            mejor = im
        if min(mejor.size) >= 128:
            break
    if mejor is None or min(mejor.size) < 32:
        return f"logos.{nombre}: no salió ({ultimo or 'muy chico'}); prueba `sitio:<su dominio>`, `x:<su cuenta>` o la URL de la imagen, o quítalo"
    mejor.resize((256, 256), Image.LANCZOS).save(destino)
    guardado.parent.mkdir(exist_ok=True)
    shutil.copy2(destino, guardado)
    return None


def imagen(nombre: str, datos: dict) -> str | None:
    """Una foto real: la de la página (su og:image) o la URL de la imagen, a public/web/img-<nombre>.jpg."""
    if datos.get("archivo"):
        return None if (RAIZ / "public" / datos["archivo"]).exists() else f"imagenes.{nombre}: no está public/{datos['archivo']}"
    destino = RAIZ / "public" / "web" / f"img-{nombre}.jpg"
    if destino.exists():
        return None
    if str(datos.get("url") or "").startswith(origen.BANCOS):
        from bancos import Falla, resolver
        try:
            de = resolver("foto", datos["url"])
        except Falla as e:
            return f"imagenes.{nombre}: {e}"
        ref, de_ella = datos["url"], {k: de[k] for k in ("licencia", "pagina") if de.get(k)}
        origen.apuntar(RAIZ / origen.APUNTE, nombre, de_ella, "imagenes")
        origen.apuntar(RAIZ / origen.APUNTE, ref, de_ella, "bancos")
        if mal := licencia_mal(f"imagenes.{nombre}", ref, de_ella):
            return mal
        datos = {**datos, "url": de["url"]}
    try:
        from PIL import Image
        import io
        pedido = urllib.request.Request(datos["url"], headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0 Safari/537.36"})
        with urllib.request.urlopen(pedido, timeout=20) as r:
            crudo, tipo = r.read(), r.headers.get("content-type", "")
        if "html" in tipo:
            pagina = crudo.decode("utf-8", errors="replace")
            mm = re.search(r'<meta[^>]+(?:property|name)=["\'](?:og:image|twitter:image)["\'][^>]*content=["\']([^"\']+)', pagina, re.I) or \
                re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]*(?:property|name)=["\'](?:og:image|twitter:image)', pagina, re.I)
            if not mm:
                return f"imagenes.{nombre}: la página no trae foto para compartir; pon la URL de la imagen"
            from html import unescape
            from urllib.parse import urljoin
            with urllib.request.urlopen(urllib.request.Request(urljoin(datos["url"], unescape(mm.group(1))), headers=pedido.headers), timeout=20) as r:
                crudo = r.read()
        im = Image.open(io.BytesIO(crudo)).convert("RGB")
        if im.width < 400:
            return f"imagenes.{nombre}: muy chica ({im.width}×{im.height})"
        destino.parent.mkdir(parents=True, exist_ok=True)
        im.save(destino, quality=90)
    except Exception as e:  # noqa: BLE001 — se dice y se sigue con lo demás
        return f"imagenes.{nombre}: {e}"
    return None


# --- la voz ----------------------------------------------------------------------------------------------------------


def pedir(ruta: str, datos: dict | None = None) -> dict:
    url = os.environ.get("HERMET_URL", "http://127.0.0.1:4848").rstrip("/") + ruta
    pedido = urllib.request.Request(url, data=json.dumps(datos).encode() if datos else None, headers={"content-type": "application/json"})
    try:
        with urllib.request.urlopen(pedido, timeout=120) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"la voz: {json.load(e).get('error', e)} (VOZ.md de video-base: «Si falla»)")
    except urllib.error.URLError as e:
        raise RuntimeError(f"Hermit no contesta en {url}: {e.reason}")


def terminos(g: director.Guion) -> str:
    """Los nombres propios del guion, de pista para el transcriptor: lo que va en mayúscula sin empezar oración."""
    vistos, antes = [], "."
    for w in g.crudas:
        limpia = w.strip("«»\"'()¿?¡!.,;:")
        if limpia[:1].isupper() and not antes.endswith((".", "?", "!", ":")) and len(limpia) > 2 and limpia not in vistos:
            vistos.append(limpia)
        antes = w
    return ",".join(vistos[:40])


def voz(args: dict, g: director.Guion) -> str | None:
    """La voz solo si el guion cambió desde la última (o si no hay). Devuelve el error, si lo hubo."""
    firma = hashlib.sha1((RAIZ / "guion.md").read_bytes()).hexdigest()
    hecha = RAIZ / "fuentes" / "voz" / "guion.sha1"
    lista = (RAIZ / "public" / "voz" / "narracion.wav").exists() and (RAIZ / "fuentes" / "voz" / "palabras.json").exists()
    # Si `--solo-voz` la está haciendo de fondo para este mismo guion, se espera esa: pedirla otra vez la pondría en fila
    # detrás de la primera. Quien la hace de fondo (`--de-fondo`) no espera su propia marca.
    pidiendo = RAIZ / "fuentes" / "voz" / "pidiendo"
    en_curso = lambda: pidiendo.exists() and pidiendo.read_text().strip() == firma and time.time() - pidiendo.stat().st_mtime < 600
    if not args.get("de-fondo") and en_curso():
        print("  la voz se está haciendo de fondo: la espero…", flush=True)
        while en_curso() and not (hecha.exists() and hecha.read_text().strip() == firma):
            time.sleep(1)
        lista =(RAIZ / "public" / "voz" / "narracion.wav").exists() and (RAIZ / "fuentes" / "voz" / "palabras.json").exists()
        if not (lista and hecha.exists() and hecha.read_text().strip() == firma) and (RAIZ / "voz.log").exists():
            print("  la voz de fondo no salió: " + (RAIZ / "voz.log").read_text(encoding="utf-8", errors="replace").strip()[-300:], flush=True)
    if not args.get("studio") and not args.get("audio"):
        if lista and (not hecha.exists() or hecha.read_text().strip() == firma):
            return None
        return ("el guion cambió desde la voz: corre hacer.py con --studio <Voz> o --audio <archivo>" if lista
                else "falta la voz: --studio <Voz> o --audio <archivo>")
    pidiendo.parent.mkdir(parents=True, exist_ok=True)
    pidiendo.write_text(firma)
    try:
        return voz_nueva(args, g, firma, hecha, lista)
    finally:
        pidiendo.unlink(missing_ok=True)


def voz_nueva(args: dict, g: director.Guion, firma: str, hecha: Path, lista: bool) -> str | None:
    if args.get("studio"):
        if lista and hecha.exists() and hecha.read_text().strip() == firma:
            return None
        audio = RAIZ / "fuentes" / "voz" / "narracion.wav"
        try:
            for intento in (1, 2):
                t = pedir("/api/voz/generar", {"voz": args["studio"], "archivo": str((RAIZ / "guion.md").resolve()), "salida": str(audio.resolve())})
                while t["estado"] in ("en-fila", "generando"):
                    t = pedir(f"/api/voz/trabajos/{t['id']}?esperar=40")
                # AI Studio a veces cierra su página o pierde la descarga a medias: se pide otra vez, una sola. La cuota
                # del día y la cuenta sin conectar no se arreglan repitiendo.
                if t["estado"] != "error" or intento == 2 or any(x in str(t.get("error", "")).lower() for x in ("cuota", "429", "cuenta", "sesión", "llave", "saldo", "crédito", "credito", "no tiene esa voz")):
                    break
                print(f"  la voz falló ({str(t.get('error'))[:80]}); otra vez…", flush=True)
            if t["estado"] == "error":
                return f"la voz: {t['error']} (VOZ.md de video-base: «Si falla»)"
        except RuntimeError as e:
            return str(e)
    else:
        audio = Path(args["audio"])
    r = correr(PY + [str(SKILL / "scripts" / "voz.py"), str(audio), terminos(g)])
    if r.returncode:
        return "voz.py: " + cola(r, 900)
    for linea in r.stdout.splitlines():
        if linea.startswith(("voz:", "AVISO", "aviso")) or "repetido" in linea or "CIFRA" in linea:
            print("  " + linea, flush=True)
    hecha.parent.mkdir(parents=True, exist_ok=True)
    hecha.write_text(firma + "\n")
    return None


# --- después del material ----------------------------------------------------------------------------------------------


def medible(guion: dict) -> tuple[list[str], dict[int, set[str]]]:
    """
    reglas.mjs, sin renderizar: lo citado chico, cortado o tapado, las marcas fuera y las capturas en tira. Devuelve los
    hallazgos y, de los «cita tapada», qué mover en qué momento: un rótulo o una pegatina que cae sobre lo citado se van
    al otro lado sin que el agente dé otra vuelta (era la mayoría de los arreglos de las revisiones a mano).
    """
    # Cada medio segundo: lo que tapa una cita se queda segundos, y a 0,2 s medirlo eran 29 s en un episodio de seis minutos.
    # `--minimo 0.6`: en dos muestras seguidas; con una sola contaba lo que dura un cuadro de una entrada.
    r = correr(["node", str(SKILL / "scripts" / "reglas.mjs"), "--paso", "0.5", "--minimo", "0.6"])
    # Lo de la tarjeta de la marca (el logo, la despedida) no es del episodio: su entrada animada a veces se mide a medias.
    de_la_marca = {b["id"] for p in guion["parrafos"] for b in p["beats"] if b["v"].get("tipo") == "logo"}
    hallazgos = [l.strip() for l in r.stdout.splitlines() if re.match(r"\s*b\d+\s", l) and l.split()[0] not in de_la_marca]
    momento = {b["id"]: b.get("momento") for p in guion["parrafos"] for b in p["beats"]}
    mover: dict[int, set[str]] = {}
    for h in hallazgos:
        if "cita tapada" not in h or not momento.get(h.split()[0]):
            continue
        # Quién tapa: una pegatina sale como su imagen o como su caja vacía («DIV»); un rótulo, con su texto.
        beat = next(b for p in guion["parrafos"] for b in p["beats"] if b["id"] == h.split()[0])
        rotulos = [e for e in beat["v"].get("encima") or [] if e.get("tipo") == "rotulo"]
        quien = h.rsplit("por «", 1)[-1].rstrip("»)").upper()
        # Si el texto de quien tapa es el de uno de esos rótulos (el hallazgo lo trae recortado).
        es = lambda cuales: any(quien in t or t in quien for t in (str(e.get("texto", "")).upper().replace("\n", " ") for e in rotulos if cuales(e.get("estilo"))) if t)
        que = ("logos" if "/logos/" in h or quien == "DIV" else "persona" if "/recortes/" in h
               else "nota" if es(lambda s: s == "traduccion") else "sello" if es(lambda s: s == "sello")
               else "rotulos" if es(lambda s: s not in ("traduccion", "sello")) else None)
        if que:
            mover.setdefault(momento[h.split()[0]] - 1, set()).add(que)
    return hallazgos, mover


def gancho_de(m: dict, guion: dict) -> str:
    """El gancho del episodio en un renglón: el título de su portada."""
    return " ".join(x.strip() for x in str(m.get("gancho") or guion.get("gancho") or RAIZ.name).replace("\n", "/").split("/") if x.strip())


def pedir_la_portada(m: dict, guion: dict, con: str) -> subprocess.Popen | None:
    """
    La portada con IA del vertical, de fondo (`pedir_portada` de la base), si el usuario eligió con qué en «Imágenes»:
    el gancho con la letra del noticiero y, de referencia, el recorte de la primera persona y el primer logo que ya
    bajaron. No mira el episodio, que aún no se renderiza.
    """
    if not con:
        return None
    refs, partes = [], []
    for clave, carpeta, que in (("personas", "recortes", "a cut-out photo of {n}, who the story is about (keep the face exactly as it is)"),
                                ("logos", "logos", "the logo of {n} (keep it exactly as it is)")):
        for nombre in (m.get(clave) or {}):
            archivo = RAIZ / "public" / carpeta / f"{nombre}.png"
            if archivo.exists():
                refs.append(archivo)
                partes.append(que.format(n=nombre))
                break
    lineas = [l.strip() for l in (RAIZ / "guion.md").read_text(encoding="utf-8").splitlines() if l.strip()]
    titulo = next((l[2:].strip() for l in lineas if l.startswith("# ")), RAIZ.name)
    abre = " ".join(l for l in lineas if not l.startswith("#"))[:300]
    estilo = ("Style: the same look as the video, a dry, mocking tech newscast for social media: a near-black background "
              "(#0d0d10), the people and logos of the story as big cut-out photos, like a tabloid collage, with one bright "
              "accent (orange #ff7a1a or red #ff3b30). Title font: very heavy condensed capitals (like Anton), filled with a "
              "yellow-to-orange-to-red gradient (#ffe066, #ff9a1f, #ff3d17) with a dark outline."
              + "".join(f" Attached image {k + 1}: {p}." for k, p in enumerate(partes)))
    que = f"The episode ({titulo}) opens with: \"{abre}\". Main subject: who or what that story is about, big, reacting."
    return pedir_portada(RAIZ, con, gancho_de(m, guion), estilo, que, refs)


def fondo_de_portada(m: dict, guion: dict) -> str:
    """
    El beat que da el cuadro de la portada: uno que no sea texto citado, si lo hay. Nunca uno con algo ajeno, salvo en un
    episodio hecho antes de los límites de origen.py, que se queda con la portada que tenía.
    """
    beats = [b for p in guion["parrafos"] for b in p["beats"]]
    if origen.nuevo(RAIZ):
        ajenos = origen.beats_ajenos(m, beats, RAIZ)
        beats = [b for b in beats if b["id"] not in ajenos] or beats
    sin_texto = [b for b in beats if b["v"].get("clip") or b["v"].get("encuadre") == "cubre" or any(e.get("tipo") == "pegado" for e in b["v"].get("encima") or [])]
    return (sin_texto or [b for b in beats if b["v"].get("tipo") == "captura"] or beats)[0]["id"]


def limites_con_la_voz(m: dict, guion: dict) -> list[str]:
    """
    Los límites de lo ajeno con lo que de verdad dura cada momento (src/timeline.json): antes de la voz solo se podían
    contar palabras. En un episodio de antes no se miden otra vez: ya lo avisó la revisión.
    """
    if not origen.nuevo(RAIZ):
        return []
    linea = json.loads((RAIZ / "src" / "timeline.json").read_text(encoding="utf8"))
    beats = [b for p in guion["parrafos"] for b in p["beats"]]
    cuando = {b["id"]: (float(b["inicio"]), float(b["fin"])) for b in linea["beats"]}
    # Lo que se pegó sobre un titular o un meme no tiene beat propio: va dentro del de su base.
    propios = [{"mo": m["momentos"][b["momento"] - 1], "k": b["momento"] - 1} if b.get("momento") else {"auto": True} for b in beats]
    errores, _ = director.del_material(m, propios, float(linea["duracion"]), [cuando[b["id"]] for b in beats])
    return errores


def portada(m: dict, guion: dict, vertical: bool, hecha: Path | None = None) -> str | None:
    """
    La del vertical (PORTADA.md de video-base): la generada con IA (`hecha`) o, sin ella, el gancho en un renglón sobre
    un cuadro del episodio, de un beat que no sea texto citado si lo hay. final.py la pega de primer cuadro.
    """
    destino = RAIZ / "portada.png"
    if not vertical or destino.exists():
        return None
    if hecha:
        # Ya viene a 1080×1920.
        shutil.copy(hecha, destino)
        return None
    elegido = fondo_de_portada(m, guion)
    r = correr(["node", "revisar.mjs", "0.95", elegido], env={**os.environ, "VIDEO_EL_DIFF": str(SKILL)})
    cuadro = RAIZ / "revision" / f"{elegido}_95.jpg"
    if r.returncode or not cuadro.exists():
        return "la portada: no salió el cuadro de fondo: " + cola(r, 400)
    # El título de la portada: el `portada_titulo` escrito para la miniatura; si no, el gancho en una línea, limpio.
    titulo = titulo_portada(m.get("portada_titulo") or "") or titulo_portada(
        " ".join(x.strip() for x in str(m.get("gancho") or guion.get("gancho") or RAIZ.name)
                 .replace("\n", "/").split("/") if x.strip()))
    # La portada usa la letra de los títulos del estilo (Anton, la de estilo.ts) en su crema, no la Arial Black por defecto.
    fuente = BASE.parent / "assets" / "fonts" / "Anton-Regular.ttf"
    r = correr(["node", str(BASE / "portada_sin_ia.mjs"), str(cuadro), str(destino), "--titulo", titulo,
                "--fuente", str(fuente), "--color", "#f4ead2"])
    return None if destino.exists() else "la portada: " + cola(r, 400)


def _jsround(x: float) -> int:
    """El `Math.round` de la plantilla (la mitad sube), que no es el `round` de Python (la mitad al par)."""
    return math.floor(x + 0.5)


def _norm(s: str) -> str:
    """Como `norm` de `useBeat` (plantilla/src/piezas.tsx): sin tildes ni mayúsculas, solo letras a-z y cifras."""
    s = "".join(c for c in unicodedata.normalize("NFD", str(s)) if not 0x300 <= ord(c) <= 0x36F).lower()
    return re.sub(r"[^a-z0-9]", "", s)


def encima(beats: list[dict], fps: int) -> list[dict]:
    """
    Lo que la plantilla pega encima de cada escena (`v.encima` de cada beat, `Encima` de plantilla/src/escenas/
    Encima.tsx), como capas del contrato, en los cuadros en que se ve: cada `rotulo` (la cifra, el apodo, la placa, la
    traducción y el sello de goma) es un `texto` con lo que dice al final; cada `logo`, un `logo`, y cada `pegado` (el
    recorte de una persona), un `material`, con su imagen; la mano que señala (`senal`), un `adorno`. Los cuadros salen
    como en `useTramo`: entra en la palabra de `en` o en `t` del beat, y sale en la de `hasta` o al acabar el beat (con el
    papel que cae encima del siguiente, que lo deja ver unos cuadros más). Lo que no llega a verse no es capa.
    """
    capas = []
    for i, b in enumerate(beats):
        v = b.get("v") or {}
        palabras = b.get("palabras") or []
        inicio, fin = float(b["inicio"]), float(b["fin"])
        desde = _jsround(inicio * fps)
        # El cuadro en que acaba su `<Sequence>` (Video.tsx), contado desde el beat, y lo que dura para `useBeat`.
        papel = i + 1 < len(beats) and (beats[i + 1].get("v") or {}).get("entra") == "papel"
        tope = max(1, _jsround(fin * fps) - desde) + (9 if papel else 0)
        duracion = max(1, _jsround((fin - inicio) * fps))

        def en(texto: str) -> int:
            k = next((k for k, p in enumerate(palabras) if _norm(p["t"]).startswith(_norm(texto))), -1)
            return max(0, _jsround((palabras[k]["s"] - inicio) * fps)) if k >= 0 else _jsround(duracion / 2)

        for k, e in enumerate(v.get("encima") or []):
            tipo = e.get("tipo")
            if tipo not in ("rotulo", "logo", "pegado", "senal"):
                continue
            f0 = en(e["en"]) if e.get("en") else _jsround((e.get("t") or 0) * duracion)
            f1 = min(en(e["hasta"]) if e.get("hasta") else duracion + 1, tope)
            if f1 <= f0:
                continue
            id, f0, f1 = f"{b['id']}-{tipo}-{k + 1}", desde + f0, desde + f1
            if tipo == "rotulo":
                estilo = e.get("estilo") or "crema"
                texto = str(e.get("texto") or "")
                # Se ve en mayúsculas, salvo la traducción y lo que pide `minusculas`.
                if estilo != "traduccion" and not e.get("minusculas"):
                    texto = texto.upper()
                if texto.strip():
                    html = f'<div class="rotulo {escape(estilo)}">{escape(texto, quote=False).replace(chr(10), "<br>")}</div>'
                    capas.append(declaracion.texto(id, f0, f1, html, z=10, cls=f"rotulo {estilo}"))
            elif tipo == "senal":
                capas.append(declaracion.adorno(id, f0, f1, '<div class="senal"></div>', z=10, cls="senal"))
            elif e.get("img"):
                html = f'<img src="{escape(str(e["img"]))}">'
                capas.append(declaracion.material(id, f0, f1, html=html, pieza="logo" if tipo == "logo" else "material",
                                                  z=10, cls=tipo))
    return capas


def _ancho_subs(t: str) -> float:
    """`ancho` de plantilla/src/subtitulos.tsx: lo que mide una página en Inter 900 a 70 px."""
    def em(c: str) -> float:
        if c == " ":
            return 0.42
        if c in "IÍ1.,:;!¡'|":
            return 0.34
        if c in "MWÑ%@":
            return 0.92
        return 0.68 if "0" <= c <= "9" else 0.72
    return sum(em(c) for c in t) * 70


def _limpia(t: str) -> str:
    """`limpia` de plantilla/src/subtitulos.tsx: sin comillas ni puntuación en las orillas, en mayúsculas."""
    return re.sub(r"^[\"“”«»'(\[]+|[\"“”«»')\].,;:…]+$", "", t).upper()


def paginas(palabras: list[dict]) -> list[list[dict]]:
    """
    Las páginas de subtítulos que dibuja el vertical (`paginasDe` de plantilla/src/subtitulos.tsx, la misma cuenta):
    las palabras de toda la voz, las rachas apretadas repartidas por letras (`repartir`), limpias, partidas en frases y
    cada frase en partes parejas de hasta 4 palabras que caben en dos renglones (`paginar`).
    """
    ws = [dict(w) for w in sorted(palabras, key=lambda w: w["s"])]
    i = 0
    while i < len(ws):
        j = i
        while j + 1 < len(ws) and ws[j + 1]["s"] - ws[j]["s"] < 0.07:
            j += 1
        if j - i >= 2:
            racha = ws[i:j + 1]
            letras = [max(1, sum(1 for c in str(w["t"]) if c.isalnum())) for w in racha]
            total = sum(letras)
            fin = min(ws[j + 1]["s"] - 0.08 if j + 1 < len(ws) else math.inf, racha[0]["s"] + total * 0.07)
            dura = max(fin, racha[-1]["e"]) - racha[0]["s"]
            t = racha[0]["s"]
            for w, n in zip(racha, letras):
                w["s"] = t
                t += (dura * n) / total
                w["e"] = t
        i = j + 1
    voz = [w for w in ws if _limpia(str(w["t"]))]
    frases, cur = [], []
    for k, w in enumerate(voz):
        cur.append({"t": _limpia(str(w["t"])), "s": w["s"], "e": w["e"]})
        sig = voz[k + 1] if k + 1 < len(voz) else None
        if not sig or re.search(r"[.,;:?!…][\"”»]?$", str(w["t"])) or sig["s"] - w["e"] > 0.45:
            frases.append(cur)
            cur = []

    def cabe(p: list[dict]) -> bool:
        return len(p) <= 4 and _ancho_subs(" ".join(x["t"] for x in p)) <= 2 * 820 * 0.92

    salida = []
    for f in frases:
        n = math.ceil(len(f) / 4)
        while True:
            partes, k = [], 0
            for m in range(n):
                largo = len(f) // n + (1 if m < len(f) % n else 0)
                partes.append(f[k:k + largo])
                k += largo
            if all(len(p) <= 1 or cabe(p) for p in partes):
                salida += [p for p in partes if p]
                break
            n += 1
    return salida


def subtitulos(beats: list[dict], hasta: float) -> list[dict]:
    """
    Los subtítulos del vertical como `subtitulos[]` del contrato: una línea por página, con sus palabras medidas y el
    tramo en que la dibuja `Subtitulos` (desde 0,06 s antes de su primera palabra hasta la página siguiente, 0,6 s después
    de su última palabra o el final del video, lo que llegue antes).
    """
    pags = paginas([w for b in beats for w in (b.get("palabras") or [])])
    lineas = []
    for k, pag in enumerate(pags):
        sub = declaracion.subtitulo_medido(f"sub-{k + 1}", [(w["t"], w["s"], w["e"]) for w in pag])
        sig = pags[k + 1][0]["s"] - 0.06 if k + 1 < len(pags) else math.inf
        sub["inicio"] = round(max(0, pag[0]["s"] - 0.06), 2)
        sub["fin"] = round(min(sig, pag[-1]["e"] + 0.6, hasta), 2)
        lineas.append(sub)
    return lineas


def declarar(guion: dict) -> None:
    """
    La línea de tiempo para el Editor (`src/edicion.json`): las escenas (los beats de `src/timeline.json`) y las pistas
    de audio de verdad —la voz y la música—, como en los demás estilos (`pistas.py`). El Editor arma con esto sus
    carriles; el MP4 de `out/` es la entrega, no la fuente. El render de este estilo no la lee (sigue con `timeline.json`):
    esto es solo para el Editor.

    También lo que se dibuja encima, de solo lectura, en las capas del contrato (docs/agents/editor-declaracion.md):
    lo de encima de cada escena (`encima`) y, en vertical, el gancho de arriba (`titular`), el sello del programa
    (`marca`, de `src/marca.json`) y las páginas de subtítulos (`subtitulos[]`). Todo sale de `timeline.json`, lo mismo
    que lee la plantilla, que no se toca. Un episodio sin nada de eso se declara como antes, sin `clips` ni `subtitulos`.
    """
    linea = json.loads((RAIZ / "src" / "timeline.json").read_text(encoding="utf8"))
    fps = int(linea["fps"])
    total = math.ceil(linea["duracion"] * fps)
    vertical = linea.get("formato") == "vertical"
    escenas = [{"nombre": f"{b['id']} · {b['v']['tipo']}", "f0": round(b["inicio"] * fps), "f1": round(b["fin"] * fps)}
               for b in linea["beats"]]
    sonido: dict = {}
    p = (linea.get("parrafos") or [{}])[0]
    if p.get("src") and (RAIZ / "public" / p["src"]).exists():
        desde = round(float(p.get("inicio", 0)) * fps)
        hasta = round((float(p.get("inicio", 0)) + float(p.get("duracion", 0))) * fps)
        sonido["voz"] = {"src": a_public(RAIZ / "public" / p["src"], "voz", RAIZ), "desde": desde,
                         "hasta": min(total, hasta) if total else hasta, "volumen": 1.0}
    musica = RAIZ / "public" / "audio" / "musica.wav"
    if musica.exists():
        sonido["musica"] = {"src": a_public(musica, "musica", RAIZ), "desde": 0, "hasta": total, "volumen": 0.08}
    edicion = {"titulo": str(guion.get("gancho") or "").strip() or RAIZ.name, "fps": fps,
               "ancho": 1080 if vertical else 1920, "alto": 1920 if vertical else 1080,
               "duracion": total, "escenas": escenas, "sonido": sonido}
    clips = []
    if vertical:
        # Arriba, todo el video: el gancho (dos renglones) y el sello del programa (`Gancho` de subtitulos.tsx).
        renglones = [r for r in str(linea.get("gancho") or "").split("\n") if r][:2]
        if renglones:
            html = '<div class="gancho">' + "<br>".join(escape(r, quote=False) for r in renglones) + "</div>"
            clips.append(declaracion.texto("gancho", 0, total, html, pieza="titular", z=20, cls="gancho"))
        marca = RAIZ / "src" / "marca.json"
        sello = str(json.loads(marca.read_text(encoding="utf8")).get("sello") or "") if marca.exists() else ""
        if sello.strip():
            html = f'<div class="sello">{escape(sello, quote=False)}</div>'
            clips.append(declaracion.texto("sello", 0, total, html, pieza="marca", z=20, cls="sello"))
    clips += encima(linea["beats"], fps)
    if clips:
        edicion["clips"] = clips
    if vertical and (subs := subtitulos(linea["beats"], total / fps)):
        edicion["subtitulos"] = subs
    declaracion.escribir(RAIZ / "src" / "edicion.json", edicion)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    if not (RAIZ / "src" / "Video.tsx").exists():
        sys.exit("Córrelo desde la raíz del episodio (la carpeta que creó nuevo.py).")
    a = sys.argv[1:]
    args: dict = {}
    while a:
        x = a.pop(0)
        if x in ("--studio", "--audio", "--dura", "--imagenes") and a:
            args[x[2:]] = a.pop(0)
        elif x in ("--revisa", "--sin-voz", "--solo-voz", "--otra-vez", "--de-fondo"):
            args[x[2:]] = True
        else:
            sys.exit(__doc__)
    con = con_imagenes(RAIZ, args.get("imagenes"))
    # Lo largo, antes que nada y aunque aún no haya momentos: cambiar el guion después de escribirlos los desancla todos
    # (en la primera corrida del eval el guion salió de 237 palabras para 180 y hubo que rehacer las dos cosas).
    g = director.Guion()
    if args.get("dura"):
        n, quiere = len(palabras_de(" ".join(g.crudas))), round(float(args["dura"]) * POR_MINUTO)
        if abs(n - quiere) > quiere * 0.10:
            sys.exit(f"✗ El guion tiene {n} palabras (~{n / POR_MINUTO:.1f} min) y pidieron {float(args['dura']):g} min (~{quiere} palabras, contando "
                     "la frase del logo, la despedida y la invitación): " + (f"quítale {n - quiere}." if n > quiere else f"súmale {quiere - n}."))
        if args.get("revisa") and not (RAIZ / "momentos.json").exists():
            print(f"✓ el guion mide {n} palabras (~{n / POR_MINUTO:.1f} min): ya puedes escribir momentos.json")
            return
    if args.get("solo-voz"):
        # La voz de un episodio de 6 minutos tarda unos 2: se pide de fondo en cuanto el guion mide lo que tiene que medir,
        # mientras se escriben los momentos. Después, hacer.py la encuentra hecha.
        if not args.get("de-fondo"):
            # Vuelve enseguida: la voz y las copias de las páginas siguen solas (voz.log), y hacer.py las espera.
            if not args.get("studio") and not args.get("audio"):
                sys.exit("✗ --solo-voz lleva --studio <Voz> o --audio <archivo>")
            # La marca, antes de lanzarlo: un hacer.py que llegue enseguida espera esta voz en vez de pedir otra.
            (RAIZ / "fuentes" / "voz").mkdir(parents=True, exist_ok=True)
            (RAIZ / "fuentes" / "voz" / "pidiendo").write_text(hashlib.sha1((RAIZ / "guion.md").read_bytes()).hexdigest())
            with open(RAIZ / "voz.log", "w", encoding="utf-8") as log:
                subprocess.Popen(PY + [str(Path(__file__).resolve()), *sys.argv[1:], "--de-fondo"], cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT,
                                 stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0) | getattr(subprocess, "DETACHED_PROCESS", 0))
            print("✓ el guion mide lo que debe. La voz y las copias de las páginas ya se hacen de fondo (voz.log): no las esperes, "
                  "escribe momentos.json; hacer.py las toma hechas o espera lo que les falte")
            return
        with ThreadPoolExecutor(2) as pool:
            de_las_copias = pool.submit(copias)
            error = voz(args, g)
            de_las_copias.result()
        if error:
            sys.exit("✗ " + error)
        print("✓ voz lista (public/voz/narracion.wav): hacer.py ya no la pide otra vez mientras no cambie guion.md")
        return
    m, g, mc = director.cargar()
    plan = director.revisar(m, g, mc)
    if args.get("revisa"):
        print(f"✓ momentos.json bien ({len(plan)} beats): ya puedes lanzar hacer.py de fondo")
        return

    reloj = Reloj(RAIZ)
    reloj.paso("momentos.json bien; el material y la voz, a la vez…")
    from comun import enlazar_modulos
    enlazar_modulos(RAIZ)
    trabajos: list[tuple[str, object]] = [("capturas", lambda: capturas(m))]
    trabajos += [("recortes", lambda n=n, d=d: [e] if (e := persona(n, d)) else []) for n, d in (m.get("personas") or {}).items()]
    trabajos += [("metraje", lambda n=n, d=d: [e] if (e := clip(n, d)) else []) for n, d in (m.get("clips") or {}).items()]
    trabajos += [("fotos", lambda n=n, d=d: [e] if (e := imagen(n, d)) else []) for n, d in (m.get("imagenes") or {}).items()]
    trabajos += [("logos", lambda n=n, d=d: [e] if (e := logo(n, d)) else []) for n, d in (m.get("logos") or {}).items()]
    pedidos = sorted({mo["meme"] for mo in m.get("momentos") or [] if mo.get("meme")})
    trabajos += [("memes", lambda n=n: [e] if (e := memes.bajar(n, RAIZ.parent / "memes", RAIZ / "public" / "web" / f"meme-{memes.slug(n)}.jpg")) else []) for n in pedidos]
    if not args.get("sin-voz"):
        trabajos.append(("voz", lambda: [e] if (e := voz(args, g)) else []))
    import time
    tardo: dict[str, float] = {}

    def medido(par: tuple[str, object]) -> list[str]:
        t0 = time.time()
        try:
            return par[1]()
        finally:
            tardo[par[0]] = tardo.get(par[0], 0) + time.time() - t0

    with ThreadPoolExecutor(6) as pool:
        errores = [e for lista in pool.map(medido, trabajos) for e in lista]
    print("  " + " · ".join(f"{k} {v:.0f} s" for k, v in tardo.items()), flush=True)
    # Lo que va encima (un logo, un recorte) y no bajó no tumba el episodio: va sin él, y se dice. En la segunda corrida
    # larga del eval, el logo de TSMC (su sitio no resolvió) costó tres vueltas y cinco minutos.
    for clave, carpeta, campo in (("logos", "logos", "logo"), ("personas", "recortes", "persona")):
        for nombre in [n for n in (m.get(clave) or {}) if not (RAIZ / "public" / carpeta / f"{n}.png").exists()]:
            errores = [e for e in errores if not e.startswith(f"{clave}.{nombre}:")]
            del m[clave][nombre]
            for mo in m["momentos"]:
                if mo.get(campo) == nombre:
                    del mo[campo]
                elif isinstance(mo.get(campo), list) and nombre in mo[campo]:
                    mo[campo] = [x for x in mo[campo] if x != nombre]
            print(f"  aviso: no salió {'el logo' if clave == 'logos' else 'el recorte'} de «{nombre}»: el episodio va sin él", flush=True)
    r = correr(PY + [str(SKILL / "scripts" / "material.py")])
    if r.returncode:
        errores.append("material.py: " + cola(r, 600))

    reloj.paso("las escenas (director)…")
    guion, d = director.escribir(m, g, mc, plan)
    for aviso in d.avisos:
        print("  aviso: " + aviso, flush=True)
    errores += d.errores
    errores += [f"falta en public/: {f} (no se bajó: arriba dice por qué, o no está en `clips`, `personas` ni `imagenes`)" for f in sorted(d.faltan)
                if not any(Path(f).stem.split("-")[0] in e for e in errores)]
    errores += [f"sin traducir: {x}" for x in director.sin_traducir(guion)]
    parar(errores, "el episodio")
    for falta in origen.escribir_creditos(m, RAIZ):
        print(f"  aviso: en creditos.md falta {falta}", flush=True)
    if args.get("sin-voz"):
        print(f"✓ material y escenas listos ({sum(len(p['beats']) for p in guion['parrafos'])} beats). Con la voz: hacer.py --audio <archivo>")
        return

    # La portada con IA, de fondo desde que hay recortes y logos que enseñarle: llega mientras se mide lo demás.
    vertical = guion["formato"] == "vertical"
    con_ia = pedir_la_portada(m, guion, con) if vertical and not (RAIZ / "portada.png").exists() else None
    reloj.paso("la línea de tiempo, la música y la vista en vivo…")
    r = correr(PY + ["voz/adaptar.py"])
    parte = re.search(r"\((\d+)%\)", r.stdout)
    if (r.returncode or not parte or int(parte.group(1)) < 90) and args.get("studio"):
        # AI Studio a veces se salta una frase (una cita entre comillas, en la tercera corrida corta): se pide otra vez,
        # una sola, sin que el agente tenga que borrar la de antes a mano.
        print("  la voz no dice el guion entero: la pido otra vez…", flush=True)
        for viejo in ("narracion.wav", "narracion.wav.huella", "ai-studio.wav", "ai-studio.wav.huella", "guion.sha1", "palabras.json"):
            (RAIZ / "fuentes" / "voz" / viejo).unlink(missing_ok=True)
        if error := voz(args, g):
            sys.exit("✗ " + error)
        r = correr(PY + ["voz/adaptar.py"])
        parte = re.search(r"\((\d+)%\)", r.stdout)
    if r.returncode or not parte or int(parte.group(1)) < 90:
        sys.exit("✗ La voz no es la de este guion (adaptar.py):\n" + cola(r, 900) + "\nSi cambiaste guion.md, pide la voz otra vez: hacer.py --studio <Voz>.")
    if errores := limites_con_la_voz(m, guion):
        parar(errores + ["la voz ya está hecha y no se repite: cambia solo momentos.json y corre hacer.py otra vez"], "con la voz ya medida")
    # La música (unos 10 s en un episodio de seis minutos) se sintetiza mientras se mide: medir solo mira la imagen.
    with ThreadPoolExecutor(1) as aparte:
        musica = aparte.submit(correr, PY + ["audio/sintetizar.py"])
        r = correr(["node", "vivo.mjs"])
        if r.returncode:
            sys.exit("✗ vivo.mjs:\n" + cola(r))
        reloj.paso("lo que se mide sin renderizar…")
        hallazgos, mover = medible(guion)
        if musica.result().returncode:
            sys.exit("✗ sintetizar.py:\n" + cola(musica.result()))
    if mover:
        # Una sola vuelta: lo que tapaba una cita cambia de lado, y se mide otra vez para decir lo que quede.
        guion, d = director.escribir(m, g, mc, plan, mover)
        for cmd in (PY + ["voz/adaptar.py"], ["node", "vivo.mjs"]):
            correr(cmd)
        # Sin medir otra vez (un minuto más en un episodio de seis): lo movido se quita de la lista y se dice.
        movidos = {f"b{n:02d}" for n in range(1, 999) if any(b.get("momento", 0) - 1 in mover and b["id"] == f"b{n:02d}" for p in guion["parrafos"] for b in p["beats"])}
        hallazgos = [h for h in hallazgos if not ("cita tapada" in h and h.split()[0] in movidos)]
        print(f"  {len(mover)} escenas con algo sobre lo citado: lo de encima pasó al otro lado", flush=True)
    if hallazgos:
        print("  Lo que se midió (de acomodo; cámbialo solo si es de tu momentos.json: otra cita, otro rótulo):", flush=True)
        for h in hallazgos[:25]:
            print("  ✘ " + h, flush=True)
    if error := portada(m, guion, vertical, esperar_portada(RAIZ, con_ia, reloj.inicio, "la del gancho sobre un cuadro del episodio")):
        sys.exit("✗ " + error)
    declarar(guion)
    reloj.paso("render…")
    r = correr(PY + [str(SKILL / "scripts" / "final.py"), *(["--otra-vez"] if args.get("otra-vez") else [])])
    for linea in r.stdout.splitlines():
        if linea.startswith(("final:", "tramos:")):
            print("  " + linea, flush=True)
    video = RAIZ / "out" / "el-diff-final.mp4"
    if r.returncode or not video.exists():
        sys.exit("✗ final.py:\n" + cola(r, 2000))
    # El episodio de un vistazo: unos 70 cuadros, a lo ancho en vertical.
    from momentos import duracion
    dura = duracion(video)
    mira = hoja(video, RAIZ / "revision" / "hoja.png", cada=max(1.5, dura / 72), columnas=12 if vertical else 6, ancho=160 if vertical else 320)
    # El episodio entregado queda limpio: los .huella son la marca de deduplicación de Flow y de la voz junto a cada
    # archivo bajado o generado (las imágenes no gastan créditos; la voz ya está en public/voz/narracion.wav y no se
    # vuelve a pedir con el mismo guion), voz.log era del --solo-voz que ya cumplió, y el portada.jpg crudo de Flow ya
    # está en portada.png. Con el video entregado ya no hacen falta.
    for archivo_huella in RAIZ.rglob("*.huella"):
        if "node_modules" not in archivo_huella.parts:
            archivo_huella.unlink(missing_ok=True)
    (RAIZ / "voz.log").unlink(missing_ok=True)
    if (RAIZ / "portada.png").exists():
        (RAIZ / "portada.jpg").unlink(missing_ok=True)
    reloj.listo(video, [mira] + ([RAIZ / "portada.png"] if vertical else []))


if __name__ == "__main__":
    main()
