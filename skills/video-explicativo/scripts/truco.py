"""
truco.py — el video explicativo con `"aspecto": "truco"`: un truco del huerto o de la casa que pasa a la vista, en 3D (TRUCO.md).

Lo llama `hacer.py` cuando `momentos.json` lo pide; no se corre suelto. Los pasos de `momentos.json` no llevan cámara ni código:
`truco/src/escenario/plan.ts` sabe cómo se ve cada uno y `truco.mjs` lee esas mismas cuentas para revisar el video sin dibujarlo.
El proyecto lo hace `nuevo.py` como siempre; aquí su plantilla se cambia por la de `truco/`, y `src/edicion.json` es lo que dibuja
la composición «Truco» y lo que abre el Editor.
"""
import difflib
import html
import json
import re
import shutil
import subprocess
import sys
import wave
from collections.abc import Callable
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "scripts"))
import candado  # noqa: E402
import declaracion  # noqa: E402
import entrega  # noqa: E402
import hechos as H  # noqa: E402
import monetizar  # noqa: E402
from disco import guardar_json  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from frases import busca, normal, palabras_de  # noqa: E402
from hablado import fichas  # noqa: E402
from momentos import Reloj, con_imagenes, esperar_portada, hoja, pedir_portada, titulo_portada  # noqa: E402
from narracion import corregir, efectos, sonar  # noqa: E402,F401
from partes import dibujar  # noqa: E402
from plantilla import comunes  # noqa: E402
from truco_sonido import efectos_en, musica  # noqa: E402

FPS = 30
FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
# Lo que el video sigue tras la última palabra: lo que tarda en volver al principio, para que el final empalme.
RESPIRO = 1.5
# Dónde van los subtítulos, de 0 a 1 (izquierda, arriba, derecha, abajo), y el tamaño de su letra. `plan.ts` encuadra debajo.
BANDA = {"vertical": (0.06, 0.1, 0.94, 0.255), "horizontal": (0.2, 0.05, 0.8, 0.27)}
LETRA = {"vertical": 112, "horizontal": 92}
FUENTE = "LilitaOne-Regular.ttf"
# La tierra y las hojas pesan mucho: el archivo terminado no pasa de estos MB, dure lo que dure.
PESO_MB = 34


def calidad(segundos: float) -> tuple[str, ...]:
    """Las opciones del render: una calidad pareja, con un tope de datos para que no pase de `PESO_MB` (0,2 Mbit/s son del sonido).
    Va un 14 % por debajo: el video se comprime en pedazos y cada uno empieza con su búfer lleno."""
    tope = min(9000, max(2500, int(PESO_MB * 8000 * 0.86 / max(1, segundos)) - 200))
    return ("--navegadores=auto", "--crf=21", "--x264-preset=medium", f"--tope-kbps={tope}")


# Lo que lee la voz, como en hacer.py.
POR_SEGUNDO = 3.4
# Los pasos que dicen cómo funciona algo: cada uno lleva el hecho que lo sostiene.
CON_HECHO = ("corte", "adentro", "compara", "peligro", "espera")
DATOS = {"aspecto", "portada_titulo", "portada_momento", "idioma", "lugar", "cosas", "momentos", "mascota", "lazo", "musica", "sin_voz", "corrige", "monetizar", "aspecto_fijo", "titular"}
SUELTAS = set("a al ante con cada como cuando de del desde donde el ella en entre es esa ese esta este la las le les lo los me mi mas más muy ni no o para pero por que se si sin sobre su sus te tu un una unas uno unos y ya "
              "an and as at by for from her his in into is it its my of on or so that the their then to with your".split())
# Lo que un truco no promete ni recomienda.
PROMESAS = re.compile(r"\b(?:cura|curan|curar|sana tu|remedio\w*|milagro\w*|infalible\w*|garantiza\w*|siempre funciona\w*|nunca falla\w*|para siempre|desintoxica\w*|adelgaza\w*|medicin\w*|enfermedad\w*|dolor de|"
                      r"cures?|heals?|remedy|miracle\w*|guarantee\w*|always works?|never fails?|detox\w*|disease\w*)\b")
QUIMICOS = re.compile(r"\b(?:cloro|lejia|lavandina|amoniaco|sosa caustica|acido muriatico|salfuman|destapacanos|agua oxigenada|bleach|ammonia|lye|drain cleaner|hydrogen peroxide|insecticida\w*|pesticida\w*|herbicida\w*)\b")


def _llano(texto: str) -> str:
    return " ".join(palabras_de(texto))


# ---------- Lo que se revisa antes de la voz ----------

def leer_hechos(raiz: Path) -> tuple[dict, list[str]]:
    """`hechos.json`: lo que se dice, cada cosa con su fuente."""
    archivo, e = raiz / "hechos.json", []
    if not archivo.exists():
        return {}, ["falta hechos.json: cada cosa que el video afirma, con su fuente (TRUCO.md)"]
    try:
        d = json.loads(archivo.read_text(encoding="utf-8"))
        fuentes, lista = dict(d.get("fuentes") or {}), list(d.get("hechos") or [])
    except (ValueError, TypeError, AttributeError) as x:
        return {}, [f"hechos.json no es el JSON que se espera: {x}"]
    for id_, f in fuentes.items():
        if not isinstance(f, dict) or not str(f.get("nombre") or "").strip() or not re.match(r"https?://\S+$", str(f.get("url") or "")):
            e.append(f"hechos.json, fuente «{id_}»: lleva `nombre` y `url`")
    hay = {}
    for k, h in enumerate(lista):
        suyas = h.get("fuente") if isinstance(h, dict) else None
        suyas = suyas if isinstance(suyas, list) else [suyas]
        if not isinstance(h, dict) or not h.get("id") or not str(h.get("dato") or "").strip() or not all(suyas) or set(suyas) - set(fuentes):
            e.append(f"hechos.json, hecho {k + 1}: lleva `id`, `dato` y `fuente`, el id de una de `fuentes`")
            continue
        hay[h["id"]] = {**h, "fuente": suyas}
    if not hay and not e:
        e.append("hechos.json no tiene `hechos`")
    return {"fuentes": fuentes, "hechos": hay, "simplificado": d.get("simplificado") or []}, e


def sin_sustento(raiz: Path, m: dict, texto: str, hechos: dict) -> list[str]:
    """Lo que se afirma sin decir de dónde sale, y lo que un truco no promete."""
    e = []
    for k, mo in enumerate(m["momentos"]):
        suyos = mo.get("hecho")
        suyos = suyos if isinstance(suyos, list) else [suyos] if suyos else []
        if faltan := [x for x in suyos if x not in hechos["hechos"]]:
            e.append(f"momento {k + 1}: el hecho «{faltan[0]}» no está en hechos.json")
        elif mo.get("paso") in CON_HECHO and not suyos:
            e.append(f"momento {k + 1} ({mo['paso']}): dice cómo funciona algo; pon en `hecho` el de hechos.json que lo sostiene")
    rotulos = " · ".join(str(r.get("texto") or "") for mo in m["momentos"] for r in mo.get("rotulos") or [])
    datos = [h["dato"] for h in hechos["hechos"].values()]
    respaldo = {"textos": datos, "valores": [], "anos": {int(a) for t in datos for a in re.findall(r"\b1\d{3}\b|\b20\d{2}\b", t)}}
    visto = [("guion.md", texto), ("los rótulos", rotulos), ("portada_titulo", str(m.get("portada_titulo") or ""))]
    e += H.revisar_datos(raiz, [x for x in visto if x[1]], respaldo, "hechos.json", "en" if m.get("idioma") == "en" else "es-419").errores
    for donde, t in visto:
        if x := PROMESAS.search(_llano(t)):
            e.append(f"{donde}: «{x[0]}» promete o receta: di lo que pasa, sin salud ni garantías")
        if x := QUIMICOS.search(_llano(t)):
            e.append(f"{donde}: «{x[0]}»: nada de mezclas ni productos peligrosos en un truco")
    return e


def _node(raiz: Path, doc: dict, modo: str = "todo") -> dict:
    """`truco.mjs` con el doc: las mismas cuentas que dibujan."""
    archivo = raiz / "work" / "truco.json"
    archivo.parent.mkdir(exist_ok=True)
    guardar_json(archivo, doc, indent=None)
    r = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", str(SKILL / "scripts" / "truco.mjs"), str(archivo), modo], capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        sys.exit("✗ No se pudieron leer los pasos (truco.mjs):\n" + r.stderr[-1500:])
    return json.loads(r.stdout)


def armar(m: dict, formato: str, entradas: list[float], total: float) -> dict:
    """El doc de la escena: los pasos con sus segundos."""
    ancho, alto = FORMATOS[formato]
    pasos = [{**{k: v for k, v in mo.items() if k not in ("palabra", "vez", "hecho", "nombre", "clave", "segundos")}, "a": round(a, 3), "z": round(z, 3)}
             for mo, a, z in zip(m["momentos"], entradas, [*entradas[1:], total])]
    return {"ancho": ancho, "alto": alto, "dura": round(total, 3), "lugar": m.get("lugar") or {}, "cosas": m.get("cosas") or {}, "pasos": pasos, "banda": list(BANDA[formato]),
            **{k: m[k] for k in ("mascota", "lazo") if k in m}}


# ---------- Las palabras y sus segundos ----------

def palabras_vistas(texto: str, ingles: bool) -> list[dict]:
    """Las palabras del guion como se escriben, con las que dice la voz por cada una («12» son «doce») y si cierran su frase."""
    return [{"w": visto, "dichas": palabras_de(dicho or visto)} for visto, dicho in fichas(texto, ingles) if palabras_de(dicho or visto)]


def a_la_lectura(vistas: list[dict]) -> float:
    """Los segundos de cada palabra si se leyera parejo, para revisar sin voz o para el video que no la lleva. Devuelve el final."""
    t = 0.0
    for v in vistas:
        v["s"] = t
        t += sum(0.13 + 0.05 * len(d) for d in v["dichas"])
        v["e"] = t
        t += 0.38 if re.search(r"[.?!…]\W*$", v["w"]) else 0.17 if re.search(r"[,;:]\W*$", v["w"]) else 0.0
    return vistas[-1]["e"] if vistas else 0.0


def a_la_voz(vistas: list[dict], voz: list[dict]) -> float:
    """Los segundos de cada palabra del guion, de las que oyó la transcripción: se ven como se escribieron."""
    suena = [(d, p) for p in voz for d in palabras_de(p["w"])]
    dichas = [(d, i) for i, v in enumerate(vistas) for d in v["dichas"]]
    if not suena:
        sys.exit("✗ La voz no dice nada que se entienda: genera otra.")
    for v in vistas:
        v.pop("s", None)
    for op, a0, a1, b0, b1 in difflib.SequenceMatcher(None, [d for d, _ in dichas], [d for d, _ in suena], autojunk=False).get_opcodes():
        for k in range(a1 - a0 if b1 > b0 else 0):
            v, p = vistas[dichas[a0 + k][1]], suena[b0 + min(k * (b1 - b0) // (a1 - a0) if op == "replace" else k, b1 - b0 - 1)][1]
            v["s"], v["e"] = min(v.get("s", p["s"]), p["s"]), p["e"]
    # Lo que la voz se saltó entra con lo que sigue.
    fin = max(p["e"] for p in voz)
    sigue = fin
    for v in reversed(vistas):
        if "s" not in v:
            v["s"] = v["e"] = sigue
        sigue = v["s"]
    return fin


def entradas(m: dict, vistas: list[dict]) -> tuple[list[int], list[str]]:
    """En qué palabra del guion entra cada momento; el primero, en la primera."""
    plano = [(d, i) for i, v in enumerate(vistas) for d in palabras_de(v["w"])]
    lista, fuera, malos, va = [d for d, _ in plano], [], [], 0
    for k, mo in enumerate(m["momentos"]):
        i = busca(lista, str(mo.get("palabra") or ""), int(mo.get("vez", 1)))
        if not palabras_de(str(mo.get("palabra") or "")) or i < 0:
            malos.append(f"momento {k + 1}: «{mo.get('palabra', '')}» no está en guion.md")
        elif i < va or (k and i == va):
            malos.append(f"momento {k + 1}: «{mo['palabra']}» se dice antes que el momento de antes; si se repite, pon `vez`")
        else:
            va = i
            fuera.append(plano[i][1] if k else 0)
    return fuera, malos


def con_segundos(m: dict, vistas: list[dict], lugares: list[int], fin: float) -> float:
    """Sin voz, cada momento dura al menos sus `segundos`: se corre lo que sigue."""
    for k, i in enumerate(lugares):
        hasta = lugares[k + 1] if k + 1 < len(lugares) else len(vistas)
        pide = float(m["momentos"][k].get("segundos") or 0)
        z = vistas[hasta]["s"] if hasta < len(vistas) else fin
        if (falta := pide - (z - vistas[i]["s"])) <= 0:
            continue
        for v in vistas[hasta:]:
            v["s"] += falta
            v["e"] += falta
        fin += falta
    return fin


# ---------- Los subtítulos y las capas ----------

def _mide(tam: float) -> Callable[[str], float]:
    try:
        from PIL import ImageFont
        return ImageFont.truetype(str(SKILL.parent / "video-base" / "assets" / "fonts" / FUENTE), round(tam)).getlength
    except Exception:  # noqa: BLE001 — sin Pillow, a ojo
        return lambda t: len(t) * tam * 0.5


def _renglones(ws: list[str], mide: Callable[[str], float], util: float) -> tuple[float, int] | None:
    """Dónde partir una línea en dos para que queden parejas: (lo que cuesta, en qué palabra); None si no cabe ni en dos."""
    hueco = mide("n") * 0.5
    ancho = lambda a: sum(mide(w) for w in a) + hueco * (len(a) - 1)
    if ancho(ws) <= util * 0.62:
        return 0.0, 0
    hay = [(max(ancho(ws[:k]), ancho(ws[k:])) / util + (0.5 if normal(ws[k - 1]) in SUELTAS else 0), k) for k in range(1, len(ws)) if max(ancho(ws[:k]), ancho(ws[k:])) <= util]
    if ancho(ws) <= util:
        hay.append((0.95, 0))
    return min(hay) if hay else None


def lineas(vistas: list[dict], lugares: set[int], formato: str) -> list[tuple[int, int, int]]:
    """Las palabras en subtítulos de uno o dos renglones: (desde, hasta, en cuál se parte). Ninguno cruza un punto."""
    util, mide = FORMATOS[formato][0] * (BANDA[formato][2] - BANDA[formato][0]), _mide(LETRA[formato])
    fuera, a = [], 0
    while a < len(vistas):
        z = next((k + 1 for k in range(a, len(vistas)) if re.search(r"[.?!…]\W*$", vistas[k]["w"])), len(vistas))
        # El reparto más barato de la frase, de atrás hacia delante.
        mejor: dict[int, tuple[float, list]] = {z: (0.0, [])}
        for i in range(z - 1, a - 1, -1):
            for j in range(i + 1, min(z, i + 8) + 1):
                if j not in mejor or not (r := _renglones([v["w"] for v in vistas[i:j]], mide, util)):
                    continue
                ultima = vistas[j - 1]["w"]
                costo = (j - i - 4.5) ** 2 * 0.35 + r[0] + (5 if j - i == 1 and z - a > 1 else 0) + 2
                if j < z:
                    costo += -3 if j in lugares else -1.2 if re.search(r"[,;:]\W*$", ultima) else 4 if normal(ultima) in SUELTAS else 0.6
                if i not in mejor or costo + mejor[j][0] < mejor[i][0]:
                    mejor[i] = (costo + mejor[j][0], [(i, j, r[1]), *mejor[j][1]])
        fuera += mejor[a][1] if a in mejor else [(k, k + 1, 0) for k in range(a, z)]
        a = z
    return fuera


def claves(m: dict, vistas: list[dict], lugares: list[int], grupos: list[tuple[int, int, int]]) -> set[int]:
    """Las palabras que llevan la brocha: las de `clave` y, en la línea que no tiene, la que más pesa."""
    fuera = set()
    for k, i in enumerate(lugares):
        hasta = lugares[k + 1] if k + 1 < len(lugares) else len(vistas)
        suyas = m["momentos"][k].get("clave") or []
        for c in [suyas] if isinstance(suyas, str) else suyas:
            n = len(palabras_de(c))
            tramo = [normal(v["w"]) for v in vistas[i:hasta]]
            if n and (j := busca(tramo, c, 1)) >= 0:
                fuera |= set(range(i + j, i + j + n))
    for a, z, _ in grupos:
        if not fuera & set(range(a, z)):
            fuera.add(max(range(a, z), key=lambda i: (normal(vistas[i]["w"]) not in SUELTAS, len(normal(vistas[i]["w"])), i)))
    return fuera


def capas(m: dict, formato: str, vistas: list[dict], lugares: list[int], rotulos: list[dict], total: float) -> list[dict]:
    ancho, alto = FORMATOS[formato]
    x0, y0, x1, y1 = BANDA[formato]
    F, fin = lambda s: round(s * FPS), round(total * FPS)
    grupos = lineas(vistas, set(lugares), formato)
    con_brocha, clips = claves(m, vistas, lugares, grupos), []
    W, tam = round(ancho * (x1 - x0)), LETRA[formato]
    for n, (a, z, parte) in enumerate(grupos):
        f0 = F(vistas[a]["s"] - 0.06) if n else 0
        sigue = F(vistas[z]["s"] - 0.06) if z < len(vistas) else fin
        f1 = min(sigue, F(vistas[z - 1]["e"] + 0.9), fin - F(0.15))
        palabras = []
        for i in range(a, z):
            v = vistas[i]
            de = max(0, F(v["s"]) - f0)
            palabras.append(('<i style="flex-basis:100%"></i>' if parte and i == a + parte else "")
                            + f'<span class="w{" clave" if i in con_brocha else ""}" data-t="{de} {max(de + 1, F(v["e"]) - f0)}">{html.escape(v["w"])}</span>')
        caja = declaracion.caja(W, tam, "Lilita One", 2)
        estilo = f"left:{round(ancho * x0)}px;top:{round(alto * y0)}px;width:{W}px;height:{round(alto * (y1 - y0))}px;font-size:{tam}px"
        clips.append(declaracion.subtitulo(f"sub-{n + 1}", f0, max(f0 + 1, f1), f'<div class="tr-sub" style="{estilo}"{caja}>{" ".join(palabras)}</div>', z=6, editable=True))
    letra = round(62 * min(ancho, alto) / 1080)
    for r in rotulos:
        caja = declaracion.caja(round(ancho * 0.5), letra, "Lilita One")
        cuerpo = ('<svg class="tr-hilo"><path pathLength="1" d=""/><circle/></svg>'
                  f'<div class="tr-nombre" data-ancla="{r["id"]}" style="font-size:{letra}px"{caja}>{html.escape(r["texto"])}</div>')
        clips.append(declaracion.texto(r["id"], F(r["a"]), min(fin, F(r["z"])), cuerpo, pieza="nombre", z=5, editable=True))
    return clips


def letras_portada(titulo: str) -> dict:
    """El título de la portada en sus renglones, a la letra más grande que cabe, para vertical y para la miniatura."""
    ws, fuera = titulo.split(), {}
    for k, (W, H, tope) in {"v": (920, 500, 230), "h": (580, 620, 170)}.items():
        mejor = (0, [titulo])
        mide = _mide(100)
        for corte in range(1 << max(0, len(ws) - 1)):
            reng, hoy = [], [ws[0]]
            for i, w in enumerate(ws[1:]):
                if corte >> i & 1:
                    reng.append(" ".join(hoy))
                    hoy = [w]
                else:
                    hoy.append(w)
            reng.append(" ".join(hoy))
            tam = min(tope, W / (max(mide(r) for r in reng) / 100 + 0.4), H / (1.06 * len(reng)))
            if len(reng) <= 4 and tam > mejor[0] + 2:
                mejor = (int(tam), reng)
        fuera[k] = {"tam": mejor[0], "renglones": mejor[1]}
    return fuera


# ---------- El proyecto ----------

def poner_plantilla(raiz: Path) -> None:
    """La plantilla de este aspecto en el proyecto que hizo `nuevo.py`: se va la que traía, salvo lo que alguien cambió."""
    src, de = raiz / "src", SKILL / "truco"
    if not (src / "Truco.tsx").exists():
        suya = SKILL / "plantilla" / "src"
        for f in sorted(suya.rglob("*")):
            otro = src / f.relative_to(suya)
            if f.is_file() and f.relative_to(suya).parts[0] != "datos" and otro.is_file() and otro.read_bytes() == f.read_bytes():
                otro.unlink()
        for d in sorted((d for d in src.rglob("*") if d.is_dir()), key=lambda d: -len(d.parts)):
            if not any(d.iterdir()):
                d.rmdir()
    for f in (de / "src").rglob("*.ts*"):
        (src / f.relative_to(de / "src")).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, src / f.relative_to(de / "src"))
    shutil.copy2(de / "tsconfig.json", raiz / "tsconfig.json")
    comunes(raiz, True)
    fuentes = raiz / "public" / "assets" / "truco" / "fonts"
    fuentes.mkdir(parents=True, exist_ok=True)
    shutil.copy2(SKILL.parent / "video-base" / "assets" / "fonts" / FUENTE, fuentes / FUENTE)


def anotar_fuentes(raiz: Path, hechos: dict) -> None:
    """FUENTES.md: de dónde sale cada cosa. Va también en la publicación."""
    fu = hechos["fuentes"]
    lineas_ = ["# Fuentes", "", *(f"- {x['dato']} — " + "; ".join(f"[{fu[q]['nombre']}]({fu[q]['url']})" for q in x["fuente"]) for x in hechos["hechos"].values())]
    if hechos["simplificado"]:
        lineas_ += ["", "## Lo que está simplificado", "", *(f"- {s['que'] if isinstance(s, dict) else s}" for s in hechos["simplificado"])]
    (raiz / "FUENTES.md").write_text("\n".join(lineas_) + "\n", encoding="utf-8", newline="\n")


def silencio(raiz: Path, dura: float) -> Path:
    voz = raiz / "public" / "voz.wav"
    with wave.open(str(voz), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(48000)
        f.writeframes(bytes(2 * int(dura * 48000)))
    return voz


def la_musica(raiz: Path, m: dict, total: float, hondos: list) -> None:
    """La del usuario (`musica.json` de nuevo.py o su archivo) o la que se hace aquí a la medida; `"musica": false`, ninguna."""
    apunte = raiz / "src" / "datos" / "musica.json"
    pista = (json.loads(apunte.read_text(encoding="utf-8") or "{}") or {}).get("pista") if apunte.exists() else None
    salida, marca = raiz / "public" / "musica.wav", raiz / "public" / "musica.hecha"
    if m.get("musica") is False:
        if marca.exists():
            salida.unlink(missing_ok=True)
    elif pista:
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-stream_loop", "-1", "-i", str(raiz / pista), "-t", f"{total:.3f}", "-ac", "2", "-ar", "48000", str(salida)], check=True)
    elif marca.exists() or not any((raiz / p).exists() for p in ("public/musica.mp3", "musica.mp3", "public/musica.wav", "musica.wav")):
        musica(salida, total, [tuple(h) for h in hondos], (m.get("lugar") or {}).get("es") == "huerto")
        marca.write_text("", encoding="utf-8")


def comprobar(raiz: Path, m: dict, texto: str, formato: str) -> tuple[dict, list[str]]:
    """Todo lo que se sabe sin voz. Devuelve los hechos y los avisos; si algo falla, para con todo junto."""
    momentos = m.get("momentos") or []
    e = [f"`{k}` no va; lleva {', '.join(sorted(DATOS))}" for k in m if k not in DATOS and not k.startswith("_")]
    titulo = titulo_portada(m.get("portada_titulo") or "")
    if not 2 <= len(palabras_de(titulo)) <= 5:
        e.append("falta `portada_titulo`: de 2 a 5 palabras, la promesa del gancho")
    if not isinstance(momentos, list) or not momentos or not all(isinstance(x, dict) for x in momentos):
        sys.exit("✗ momentos.json:\n  " + "\n  ".join([*e, "sin `momentos`"]))
    ingles = m.get("idioma") == "en"
    vistas = palabras_vistas(texto, ingles)
    if not vistas:
        sys.exit("✗ guion.md está vacío.")
    primera = next((k + 1 for k, v in enumerate(vistas) if re.search(r"[.?!…,:]\W*$", v["w"])), len(vistas))
    if primera > 8:
        e.append(f"la primera frase tiene {primera} palabras: entera se lee desde el primer cuadro si son 8 o menos")
    lugares, malos = entradas(m, vistas)
    e += malos
    hechos, mal = leer_hechos(raiz)
    e += mal
    if not mal:
        e += sin_sustento(raiz, m, texto, hechos)
    fin = a_la_lectura(vistas)
    if len(lugares) != len(momentos):
        # Sin saber cuándo entra cada paso, al menos cómo está escrito.
        e += _node(raiz, armar(m, formato, [float(k) for k in range(len(momentos))], float(len(momentos))), "escritura")["fallos"]
        sys.exit("✗ El truco:\n  " + "\n  ".join(e))
    if m.get("sin_voz"):
        fin = con_segundos(m, vistas, lugares, fin)
    elif (k := sum(len(v["dichas"]) for v in vistas) / POR_SEGUNDO / fin) < 1:
        # A la voz, que lee más rápido que los ojos: lo que no alcance a verse se sabe antes de pagarla.
        fin *= k
        for v in vistas:
            v["s"], v["e"] = v["s"] * k, v["e"] * k
    r = _node(raiz, armar(m, formato, [vistas[i]["s"] for i in lugares], fin + RESPIRO))
    if e or r["fallos"]:
        sys.exit("✗ El truco:\n  " + "\n  ".join(e + r["fallos"]))
    return hechos, r["avisos"]


def hacer(raiz: Path, m: dict, texto: str, formato: str, args: list[str], revisa: bool, generar_voz: Callable[[list[str]], None]) -> None:
    """De los archivos del agente al video. `generar_voz`: la de `hacer.py`, que deja public/voz.wav y src/datos/voz.json."""
    hechos, avisos = comprobar(raiz, m, texto, formato)
    vertical, ingles = formato == "vertical", m.get("idioma") == "en"
    n = sum(len(v["dichas"]) for v in palabras_vistas(texto, ingles))
    monetizar.comprobar(raiz, m, vertical, palabras=n, respiro=RESPIRO)
    for a in avisos:
        print(f"⚠ {a}", flush=True)
    if revisa:
        print("✓ guion.md, momentos.json y hechos.json bien: ya puedes lanzar hacer.py de fondo")
        return
    candado.tomar(raiz)
    try:
        _hacer(raiz, m, texto, formato, args, hechos, generar_voz)
    finally:
        candado.soltar(raiz)


def _hacer(raiz: Path, m: dict, texto: str, formato: str, args: list[str], hechos: dict, generar_voz: Callable[[list[str]], None]) -> None:
    reloj, (ancho, alto), vertical, ingles = Reloj(raiz), FORMATOS[formato], formato == "vertical", m.get("idioma") == "en"
    for d in ("out", "revision", "public", "work"):
        (raiz / d).mkdir(exist_ok=True)
    titulo = titulo_portada(m["portada_titulo"])
    con = raiz / "src" / "datos" / "imagenes.json"
    donde = "a vegetable garden seen in cross-section, soil and roots below" if (m.get("lugar") or {}).get("es") == "huerto" else "a warm home kitchen counter by a window"
    ia = pedir_portada(raiz, con_imagenes(raiz, json.loads(con.read_text(encoding="utf-8"))["con"] if con.exists() else None), titulo,
                       f"Style: a stylised 3D film still, {donde}, warm sunrise light, rich clay and leaf materials, chunky rounded cream lettering with a golden brush stroke behind the key word",
                       f"The video shows this trick, step by step: {texto[:300]}. No brand names and no person's face.", horizontal=not vertical, idioma="en" if ingles else "es-419")

    reloj.paso("plantilla…")
    poner_plantilla(raiz)
    anotar_fuentes(raiz, hechos)
    vistas = palabras_vistas(texto, ingles)
    lugares, _ = entradas(m, vistas)
    if m.get("sin_voz"):
        fin = con_segundos(m, vistas, lugares, a_la_lectura(vistas))
        voz = silencio(raiz, fin)
    else:
        reloj.paso("voz…")
        generar_voz(args)
        voz = raiz / "public" / "voz.wav"
        dichas = json.loads((raiz / "src" / "datos" / "voz.json").read_text(encoding="utf-8"))
        fin = max(a_la_voz(vistas, dichas["palabras"]), 0.0)
    # El último cuadro cae en su sitio: el total es un número entero de cuadros.
    total = round((fin + RESPIRO) * FPS) / FPS
    monetizar.comprobar(raiz, m, vertical, voz=None if m.get("sin_voz") else voz, palabras=sum(len(v["dichas"]) for v in vistas), respiro=RESPIRO)

    reloj.paso("los pasos…")
    doc = armar(m, formato, [0.0, *(max(0.0, vistas[i]["s"] - 0.1) for i in lugares[1:])], total)
    # La voz no cae clavada en lo estimado: ya grabada, un paso puede quedar algo más corto o más largo.
    r = _node(raiz, {**doc, "holgura": 0 if m.get("sin_voz") else 0.3})
    if r["fallos"]:
        sys.exit("✗ Con los segundos de la voz:\n  " + "\n  ".join(r["fallos"]))
    for a in r["avisos"]:
        print(f"  aviso: {a}", flush=True)
    F = lambda s: round(s * FPS)
    nombres = [str(mo.get("nombre") or mo["palabra"]).strip(" .,:;¿?¡!") for mo in m["momentos"]]
    escenas = [{"nombre": f"{k + 1}. {x[:1].upper()}{x[1:]}", "f0": F(p["a"]), "f1": F(p["z"])} for k, (x, p) in enumerate(zip(nombres, doc["pasos"]))]
    luce = m.get("portada_momento")
    k = luce - 1 if isinstance(luce, int) and 0 < luce <= len(escenas) else next((i for i in range(len(doc["pasos"]) - 1, -1, -1) if doc["pasos"][i]["paso"] == "resultado"), len(escenas) - 1)
    p = doc["pasos"][k]
    t_portada = min(p["a"] + (p["z"] - p["a"]) * 0.7, total - 2.4)
    edicion = {"titulo": titulo, "fps": FPS, "ancho": ancho, "alto": alto, "duracion": F(total), "css": (SKILL / "truco" / "truco.css").read_text(encoding="utf-8"),
               "clips": capas(m, formato, vistas, lugares, r["rotulos"], total), "videos": [], "escenas": escenas, "aspecto": "truco", "idioma": "en" if ingles else "es-419",
               "truco": doc, "portada": {"t": round(t_portada, 2), **letras_portada(titulo)}}

    reloj.paso("sonido…")
    la_musica(raiz, m, total, r["hondos"])
    suena = [(t, n, g * 0.62) for t, n, g in r["suena"]]
    edicion["sonido"] = sonar(raiz, voz, efectos(suena, total, efectos_en(raiz / "public" / "sfx-truco", {n for _, n, _ in suena})), total)
    edicion["audio"] = f"sonido.wav?v={int((raiz / 'public' / 'sonido.wav').stat().st_mtime)}"
    declaracion.escribir(raiz / "src" / "edicion.json", edicion)

    reloj.paso("render…")
    comprobar_disco(raiz)
    mudo, final = raiz / "out" / f"_{raiz.name}-video.mp4", raiz / "out" / f"{raiz.name}.mp4"
    dibujar(raiz, mudo, "Truco", calidad=calidad(total))
    entrega.con_sonido(raiz, mudo, final)

    reloj.paso("portada…")
    png = entrega.portada(raiz, final, "truco", esperar_portada(raiz, ia, reloj.inicio, "la que se dibuja con su escena"),
                          {"propuesto": titulo, "fuente": f"public/assets/truco/fonts/{FUENTE}", "color": "#fff6e0"}, vertical)
    reloj.paso("comprobación…")
    bien = entrega.comprobado(final, ancho, alto)
    lamina = hoja(final, raiz / "revision" / "hoja.png")
    entrega.limpiar(raiz, "work/truco.json")
    if not bien:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    monetizar.comprobar(raiz, m, vertical, video=final)
    print("  Las fuentes (FUENTES.md) van también en el texto de la publicación.", flush=True)
    reloj.listo(final, [lamina, png])
