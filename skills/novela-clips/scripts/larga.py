"""larga.py — varias partes ya hechas de una historia en un solo video largo, con capítulos. No genera nada: usa los clips,
las voces y los subtítulos que cada parte ya tiene, y no toca sus carpetas.

    python -I -B -X utf8 <skill>/scripts/larga.py nueva <carpeta> --titulo "<título>" <parte 1> <parte 2> …
    python -I -B -X utf8 <skill>/scripts/larga.py armar <carpeta> [--rehacer]
    python -I -B -X utf8 <base>/scripts/unir.py <nombre> --en <carpeta> --estilo <estilo> --formato <formato>
    python -I -B -X utf8 <skill>/scripts/larga.py capitulos <carpeta>

`nueva` escribe `larga.json`: las partes en orden, el título de cada capítulo y las escenas que propone dejar fuera, con su
porqué: el repaso con que abre una parte (una línea o un clip que ya salió, o «en el capítulo anterior») y el cierre que solo
anuncia la siguiente. Se cambia a mano antes de armar.

Si las partes llevan la música de `banda.py`, el largo no junta sus trozos: `armar` escribe su `banda.json` con los mismos tonos y
golpes y compone una sola, del principio al último acorde. Si el Editor la cambió en alguna parte, cada una conserva la suya.

`armar` copia los clips a la carpeta nueva y escribe su `recortes.json`: los cortes, los audios y los textos que cada parte
tenía en el Editor, los subtítulos pegados a su clip, el mismo volumen en todas las partes (baja las más fuertes hasta la más
baja, y el máster de `unir.py` sube el conjunto), un fundido a negro entre capítulos y el título de cada uno al entrar (más abajo o más arriba con `y` en su parte de `larga.json`). Desde
ahí es un proyecto como otro: lo arma `unir.py` y se edita en el Editor. Si ya se editó, `armar` para, salvo con `--rehacer`.

`capitulos` mide el montaje de ahora y deja `capitulos.txt` para la descripción de YouTube. Se corre al final y otra vez si se
cambia algo en el Editor.
"""
import argparse
import hashlib
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from difflib import SequenceMatcher
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
import comun  # noqa: E402
import capitulos as cap  # noqa: E402
import unir  # noqa: E402
import voz_tts  # noqa: E402
from disco import guardar_json  # noqa: E402
from momentos import palabras_de  # noqa: E402

LARGA, MARCA, BANDA = "larga.json", "larga.huella", "banda.json"
# Desde cuánto se parecen dos líneas para que la segunda sea un repaso, y cuántas palabras tiene que tener.
PARECIDO, MINIMO_LINEA = 0.8, 4
REPASO = re.compile(r"\b(?:(?:capitulo|episodio|parte|novela) anterior|anteriormente|previously|last episode|earlier that)\b")
ANUNCIO = re.compile(r"\b(?:continuara|(?:siguiente|proxima|segunda|tercera) parte|(?:siguiente|proximo) (?:capitulo|episodio)|parte (?:dos|tres|\d+)|"
                     r"suscribete|sigueme|siguenos|to be continued|next (?:part|episode)|part (?:two|three|\d+))\b")
# Un título que solo cuenta: no dice qué pasa en el capítulo.
NUMERO = r"(?:parte|capitulo|episodio|part|chapter|episode)\s*(?:\d+|[ivx]+|uno|dos|tres|cuatro|cinco|final|one|two|three)?"
BAJA = 12
FUNDIDO = {"transicion": "fadeblack", "transicionDur": 0.6}
# El título de cada capítulo: cuándo entra y sale desde el principio del suyo, y dónde va (arriba, lejos de los subtítulos).
ROTULO = {"entra": 0.6, "dura": 2.8, "x": 0.5, "y": {"vertical": 0.16, "horizontal": 0.14}, "tamano": {"vertical": 92, "horizontal": 84}}
# Lo que respira la última escena de un capítulo tras su última palabra, para que el fundido no se la coma.
RESPIRO = 0.45
# Lo mismo en la última escena del video: la cara del final se queda, y su sonido se apaga en vez de cortarse.
CIERRE, APAGA = 1.2, 0.6
# Lo que la música acaba antes que el video: si se pasa, aunque sea un cuadro, `unir.py` la apaga en 1,5 s y se come el último acorde.
JUSTO = 0.05


def para(motivos: list[str]) -> None:
    if motivos:
        sys.exit("✗ " + "\n✗ ".join(motivos))


# ---------- Una parte ----------

class Parte:
    """Un proyecto de clips ya montado: su `recortes.json`, sus archivos, lo que se dice en cada clip y dónde se corta."""

    def __init__(self, carpeta: Path, transcribe: bool = True):
        self.carpeta, self.nombre, self.transcribe = carpeta, carpeta.name, transcribe
        crudo = comun.leer_json(carpeta / "recortes.json", {})
        crudo = crudo if isinstance(crudo, dict) else {}
        # El de antes era un mapa plano, clip por clip.
        self.doc = crudo if crudo.get("version") == 2 else {"clips": crudo}
        clips = self.doc.get("clips")
        self.clips = {k: v for k, v in clips.items() if isinstance(v, dict)} if isinstance(clips, dict) else {}
        self.rutas = {c.stem: c for c in sorted((carpeta / "clips").glob("esc-*.mp4"))}
        for f in self.lista("fuentes"):
            if isinstance(f.get("id"), str) and isinstance(f.get("ruta"), str) and not unir.ID_ESCENA.match(f["id"]):
                self.rutas.setdefault(f["id"], (carpeta / f["ruta"]).resolve())
        self.oido = comun.leer_json(carpeta / "revision" / unir.TRANSCRIPCIONES, {})
        self.voces = comun.leer_json(carpeta / "voces" / "personajes.json", {})
        self._oidos: dict[str, tuple[list[dict], float]] = {}

    def lista(self, clave: str) -> list[dict]:
        hay = self.doc.get(clave)
        return [x for x in hay if isinstance(x, dict)] if isinstance(hay, list) else []

    def lineas_tts(self, cid: str) -> list[dict]:
        """Las líneas con voz fija de una escena, con el WAV que ya tiene cada una."""
        lineas = comun.leer_json(self.carpeta / "voces" / f"{cid}.json", []) if self.voces and unir.ID_ESCENA.match(cid) else []
        fuera = []
        for x in lineas:
            voz, texto = self.voces.get(x["quien"]), x["texto"].strip()
            wav = voz_tts._wav_para(self.carpeta / "revision" / "voz", cid, voz, texto) if voz else None
            if not wav or not wav.is_file():
                sys.exit(f"✗ {self.nombre}: la voz de {cid} («{texto[:40]}») no está hecha. Vuelve a montar esa parte con unir.py "
                         "y repite: aquí no se genera ninguna voz")
            fuera.append({"quien": x["quien"], "voz": voz, "texto": texto, "wav": wav})
        return fuera

    def oir(self, cid: str) -> tuple[list[dict], float]:
        """Lo que se dice en un clip, en sus segundos, y dónde acaba si nadie lo decidió: lo que ya se oyó al montar la parte.
        Solo si el clip cambió desde entonces, o la parte es de antes de guardarlo, se transcribe una copia."""
        if cid in self._oidos:
            return self._oidos[cid]
        clip, guardado = self.rutas[cid], self.oido.get(cid) or {}
        if lineas := self.lineas_tts(cid):
            entra = voz_tts.tiempos([voz_tts._duracion(x["wav"]) for x in lineas], unir.duracion(clip))
            segs = [{"start": a, "end": b, "text": x["texto"]} for (a, b), x in zip(entra, lineas)]
        elif unir.es_imagen(clip) or not unir.con_audio(clip):
            segs = []
        elif isinstance(guardado.get("segmentos"), list) and guardado.get("huella") == unir._huella(clip):
            segs = guardado["segmentos"]
        elif not self.transcribe:
            raise LookupError(cid)
        else:
            from hermit import transcribir
            print(f"· Oyendo {self.nombre}/{cid}…", flush=True)
            with tempfile.TemporaryDirectory() as tmp:
                segs = transcribir(Path(shutil.copy2(clip, tmp))).get("segmentos", [])
        self._oidos[cid] = segs, unir.corte(clip, segs)
        return self._oidos[cid]

    def fin(self, cid: str) -> float:
        return self.oir(cid)[1]


def montaje(doc: dict, rutas: dict[str, Path], fin) -> list[dict]:
    """Los bloques de un proyecto en su línea de tiempo, con la cuenta de `main` de unir.py: `clip`, sus tramos `segs`, su segundo
    de salida `S`, cuánto dura (`dur`), su `vel` y si es `normal`. `fin(id)`: dónde se corta un clip que no lo dice."""
    ajustes = doc["clips"]
    ids = [*rutas, *(c for c, a in ajustes.items() if c not in rutas and a.get("fuente") in rutas)]
    orden = [c for c in dict.fromkeys(x for x in doc.get("orden") or [] if isinstance(x, str)) if c in ids]
    minimo, piezas = unir.MIN_PEDAZO, []
    for cid in [*orden, *(c for c in ids if c not in orden)]:
        r = ajustes.get(cid) or {}
        fuente = cid if cid in rutas else r["fuente"]
        largo, hasta, desde = unir.duracion(rutas[fuente]), float(r.get("hasta") or 0), float(r.get("desde") or 0)
        tr = str(r.get("transicion") or "")
        borde = (tr, unir.dur_transicion(tr, r.get("transicionDur")))
        if r.get("congelarEn") is not None:
            piezas.append({"clip": cid, "segs": [[0.0, max(minimo, min(30.0, (hasta or 2.0) - desde))]], "vel": 1.0, "normal": False, "borde": borde})
            continue
        acaba = min(largo, round(hasta * unir.FPS) / unir.FPS) if hasta > 0 else fin(fuente)
        ini = min(max(0.0, desde), max(0.0, acaba - 0.5))
        segs = [[ini, acaba]] if acaba - ini >= minimo else []
        for q in r.get("quita") or []:
            segs = unir.quita(segs, max(0.0, float(q[0])), min(largo, float(q[1])))
        segs = [s for s in segs if s[1] - s[0] >= minimo]
        puntos = sorted((float(p["t"]), str(p.get("transicion") or ""), p.get("transicionDur")) for p in r.get("cortes") or []
                        if 0.001 < float(p["t"]) < largo - 0.001)
        bloques: list[tuple[list, tuple]] = [([], borde)]
        for a, b in segs:
            antes = a
            for t, tipo, dura in [*(p for p in puntos if a + 0.001 < p[0] < b - 0.001), (b, None, None)]:
                if t - antes >= minimo:
                    bloques[-1][0].append([antes, t])
                    if tipo is not None:
                        bloques[-1] = (bloques[-1][0], (tipo, unir.dur_transicion(tipo, dura)))
                        bloques.append(([], borde))
                antes = t
        bloques = [b for b in bloques if b[0]]
        if bloques:
            bloques[-1] = (bloques[-1][0], borde)
        vel = max(0.25, min(4.0, float(r.get("velocidad") or 1)))
        piezas += [{"clip": cid, "segs": s, "vel": vel, "normal": not r.get("reversa"), "borde": b} for s, b in bloques]
    for p in piezas:
        p["dur"] = sum(b - a for a, b in p["segs"]) / p["vel"]
    cruces = []
    for p, q in zip(piezas, piezas[1:]):
        t = max(0.15, min(2.0, p["borde"][1])) if p["borde"][0] in unir.TRANSICIONES else 0.0
        t = min(t, max(0.0, min(p["dur"], q["dur"]) - 0.2))
        cruces.append(t if t >= 0.15 else 0.0)
    t = 0.0
    for p, cruce in zip(piezas, [*cruces, 0.0]):
        p["S"] = t
        t += p["dur"] - (cruce or (unir.CORTE_SUTIL if any(cruces) else 0.0))
    return piezas


def final(bloques: list[dict]) -> float:
    return bloques[-1]["S"] + bloques[-1]["dur"] if bloques else 0.0


def pasar(viejos: list[dict], nuevos: list[dict], a: float, b: float) -> tuple[float, float, float] | None:
    """Un tramo de la línea de tiempo de una parte en la del largo: (desde, hasta, cuánto perdió por delante). `viejos` y `nuevos` son
    los mismos bloques en una y en otra. Si caía entero en lo que se quitó, nada."""
    entra = next(((v, n) for v, n in zip(viejos, nuevos) if v["S"] + v["dur"] > a + 1e-6), None)
    sale = next(((v, n) for v, n in reversed(list(zip(viejos, nuevos))) if v["S"] < b - 1e-6), None)
    if not entra or not sale:
        return None
    ini = max(a, entra[0]["S"])
    desde = entra[1]["S"] + ini - entra[0]["S"]
    hasta = sale[1]["S"] + min(sale[0]["dur"], b - sale[0]["S"])
    return (round(desde, 2), round(hasta, 2), ini - a) if hasta - desde > 0.05 else None


def formato_de(parte: Parte) -> str:
    """El de sus clips: es lo que se ve sin recortar a nadie."""
    primero = next(iter(parte.rutas.values()))
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", str(primero)],
                       capture_output=True, text=True, check=True)
    ancho, alto = (int(x) for x in re.findall(r"\d+", r.stdout)[:2])
    return "horizontal" if ancho > alto else "vertical"


# ---------- nueva: qué se repite y cómo se llama cada capítulo ----------

def titulo_mal(titulo) -> bool:
    limpio = " ".join(palabras_de(str(titulo or "")))
    return len(limpio) < 3 or bool(re.fullmatch(NUMERO, limpio))


def titulo_de(parte: Parte) -> str:
    """El de su guion, sin el número de parte; vacío si no queda nada que diga qué pasa."""
    try:
        texto = (parte.carpeta / "guion.md").read_text(encoding="utf-8-sig")
    except OSError:
        return ""
    m = re.search(r"^#\s+(.+)$", texto, re.M)
    trozos = re.split(r"\s*[·|:—–()]\s*|\s+-\s+", m[1].strip()) if m else []
    buenos = [t for t in trozos if t and not titulo_mal(t)]
    # «El mango · Parte 2 · El acta»: el del capítulo es el último; el primero es el de la novela.
    return buenos[-1] if buenos else ""


def fuera_de(partes: list[Parte], vivos: list[list[str]]) -> list[dict[str, str]]:
    """Por cada parte, las escenas que en un video largo sobran, con el porqué."""
    propone: list[dict[str, str]] = []
    dichas: list[tuple[str, str, list[str]]] = []  # de qué parte, qué escena y sus palabras
    vistos: dict[str, str] = {}  # la huella de cada clip que ya salió
    for n, (parte, ids) in enumerate(zip(partes, vivos)):
        suyas: dict[str, str] = {}
        huellas = {c: hashlib.sha256(parte.rutas[c].read_bytes()).hexdigest() for c in ids if c in parte.rutas}
        lineas = {c: palabras_de(comun.linea_de(parte.carpeta, c)) for c in ids}
        abriendo = n > 0
        for c in ids:
            igual = next((f"{p}/{e}" for p, e, otra in dichas if min(len(lineas[c]), len(otra)) >= MINIMO_LINEA
                          and SequenceMatcher(None, lineas[c], otra, autojunk=False).ratio() >= PARECIDO), None)
            if huellas.get(c) in vistos:
                suyas[c] = f"es el mismo clip que {vistos[huellas[c]]}"
            elif abriendo and igual:
                suyas[c] = f"repite lo que se dice en {igual}"
            elif abriendo and REPASO.search(" ".join(lineas[c])):
                suyas[c] = "es un repaso de lo anterior"
            else:
                abriendo = False
        ultimo = ids[-1] if ids else None
        if n < len(partes) - 1 and ultimo and ultimo not in suyas:
            dice = " ".join(lineas[ultimo])
            if m := ANUNCIO.search(dice):
                if len(m[0].split()) * 2 >= len(dice.split()) or len(dice.split()) <= 8:
                    suyas[ultimo] = "solo anuncia la parte siguiente"
                else:
                    print(f"· Aviso: {parte.nombre}/{ultimo} anuncia la parte siguiente («{m[0]}») y además cuenta algo: déjala, o quítale esa "
                          "frase en el Editor")
        if len(suyas) == len(ids):
            suyas = {}
        propone.append(suyas)
        dichas += [(parte.nombre, c, lineas[c]) for c in ids if c not in suyas]
        vistos.update({h: f"{parte.nombre}/{c}" for c, h in huellas.items()})
    return propone


def en_orden(bloques: list[dict]) -> list[str]:
    return list(dict.fromkeys(b["clip"] for b in bloques))


def nueva(destino: Path, carpetas: list[Path], titulo: str) -> None:
    if (destino / LARGA).exists():
        sys.exit(f"✗ {destino / LARGA} ya está: cámbialo a mano, o usa otra carpeta")
    if (destino / "clips").exists():
        sys.exit(f"✗ {destino} ya es un proyecto con clips: el video largo va en una carpeta nueva")
    partes = leer_partes(destino, carpetas)
    lineas = [montaje({**p.doc, "clips": p.clips}, p.rutas, p.fin) for p in partes]
    vivos = [en_orden(x) for x in lineas]
    fuera = fuera_de(partes, vivos)
    titulos = [titulo_de(p) for p in partes]
    # El de la novela, repetido en todas, no es el de un capítulo.
    titulos = [t if t and titulos.count(t) == 1 else "" for t in titulos]
    destino.mkdir(parents=True, exist_ok=True)
    raiz = destino.resolve()
    guardar_json(destino / LARGA, {"titulo": titulo, "partes": [
        {"carpeta": ruta_corta(p.carpeta, raiz), "titulo": t, "fuera": f} for p, t, f in zip(partes, titulos, fuera)]}, indent=2)
    print(f"✓ {destino / LARGA}")
    for p, t, f, v, linea in zip(partes, titulos, fuera, vivos, lineas):
        print(f"  {p.nombre}: {len(v) - len(f)} de {len(v)} escenas · " + (f"«{t}»" if t else "falta su título: di qué pasa en ese capítulo"))
        for c, por in f.items():
            suyos = [b for b in linea if b["clip"] == c]
            a, b = suyos[0]["S"], suyos[-1]["S"] + suyos[-1]["dur"]
            dice = comun.linea_de(p.carpeta, c)
            print(f"    fuera {c}, del segundo {a:.1f} al {b:.1f} de esa parte" + (f", «{dice}»" if dice else "") + f": {por}")


def ruta_corta(carpeta: Path, desde: Path) -> str:
    """Relativa si se puede, para que la carpeta de trabajo se pueda mover entera."""
    try:
        return Path(os.path.relpath(carpeta, desde)).as_posix()
    except ValueError:  # Windows: están en discos distintos
        return carpeta.as_posix()


def leer_partes(destino: Path, carpetas: list[Path]) -> list[Parte]:
    """Las partes, comprobadas: están montadas, son de la misma historia y tienen el mismo formato."""
    carpetas = [c.resolve() for c in carpetas]
    malas = [] if len(carpetas) > 1 else ["un video largo junta dos partes o más"]
    if len(set(carpetas)) < len(carpetas):
        malas.append("hay una parte dos veces")
    for c in carpetas:
        if c == destino.resolve():
            malas.append(f"{c.name} es la carpeta del video largo: no puede ser una de sus partes")
        elif not any((c / "clips").glob("esc-*.mp4")):
            malas.append(f"{c}: no tiene clips en clips/esc-*.mp4")
    para(malas)
    partes = [Parte(c) for c in carpetas]
    elencos = {p.nombre: comun.elenco_de(p.carpeta).get("elenco") for p in partes}
    if len(set(elencos.values()) - {None}) > 1:
        malas.append("no son de la misma historia: " + ", ".join(f"{n} es de {e}" for n, e in elencos.items()))
    formatos = {p.nombre: formato_de(p) for p in partes}
    if len(set(formatos.values())) > 1:
        malas.append("hay partes verticales y horizontales (" + ", ".join(f"{n}: {f}" for n, f in formatos.items())
                     + "): juntarlas cortaría a los personajes. Junta las del mismo formato")
    para(malas)
    return partes


# ---------- armar ----------

def volumen_de(parte: Parte, bloques: list[dict], ajustes: dict[str, dict]) -> float | None:
    """Los LUFS de lo que se habla en una parte, como lo deja unir.py antes del máster: limpio y con su volumen. Nada si calla."""
    entradas, filtros = [], []

    def sumar(archivo: Path, a: float, b: float, vol: float) -> None:
        if vol > 0.001 and b - a >= 0.1 and unir.con_audio(archivo):
            k = len(filtros)
            entradas.extend(["-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", str(archivo)])
            filtros.append(f"[{k}:a:0]aresample=48000,aformat=channel_layouts=stereo,{unir.LIMPIAR},volume={vol:.3f}[a{k}]")

    salen = {b["clip"] for b in bloques}
    for b in bloques:
        r = ajustes.get(b["clip"]) or {}
        if r.get("congelarEn") is not None or r.get("silencio") or r.get("audioSeparado"):
            continue
        cid = b["clip"] if b["clip"] in parte.rutas else r["fuente"]
        archivo = parte.rutas[cid]
        if parte.lineas_tts(cid) and (hecho := parte.carpeta / "revision" / f"{cid}-voz.mp4").is_file():
            archivo = hecho
        vol = r.get("volumen")
        sumar(archivo, b["segs"][0][0], b["segs"][-1][1], 1.0 if vol is None else float(vol))
    for a in parte.lista("audios"):
        if a.get("origenClip") and not a.get("silencio") and isinstance(a.get("src"), str) and (archivo := parte.carpeta / a["src"]).is_file():
            ini = float(a.get("inicio") or 0)
            if a["origenClip"] not in salen:
                continue
            sumar(archivo, ini, float(a.get("fin") or 0) or unir.duracion(archivo), float(a.get("volumen", 1)))
    if not filtros:
        return None
    grafo = ";".join(filtros) + ";" + "".join(f"[a{k}]" for k in range(len(filtros))) + f"concat=n={len(filtros)}:v=0:a=1,ebur128[s]"
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", *entradas, "-filter_complex", grafo, "-map", "[s]", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    medidas = re.findall(r"\bI:\s+(-?\d+(?:\.\d+)?) LUFS", r.stderr)
    if r.returncode or not medidas:
        sys.exit(f"✗ {parte.nombre}: no pude medir su volumen\n{r.stderr[-600:]}")
    return v if (v := float(medidas[-1])) > unir.PISO_SILENCIO else None


def ganancias(volumenes: list[float | None]) -> list[float]:
    """Por cuánto se multiplica cada parte para que suenen igual: bajan hasta la más baja. Si una se oye muy por debajo de la
    más fuerte, las demás bajan `BAJA` dB como mucho y esa sube lo que deja el Editor, el doble: más, y el máster subiría su ruido."""
    suenan = [v for v in volumenes if v is not None]
    piso = max(min(suenan), max(suenan) - BAJA) if suenan else 0.0
    return [1.0 if v is None else round(min(2.0, 10 ** ((piso - v) / 20)), 3) for v in volumenes]


def borrar_lo_de_antes(destino: Path, rehacer: bool) -> None:
    """Quita lo que dejó el `armar` anterior. Para si la carpeta tiene algo que no es suyo o si el Editor ya la cambió."""
    marca = comun.leer_json(destino / "revision" / MARCA, {})
    recortes, clips = destino / "recortes.json", destino / "clips"
    suyos = set(marca.get("archivos") or [])
    ajenos = [f.name for f in clips.glob("*") if f"clips/{f.name}" not in suyos] if clips.is_dir() else []
    if ajenos:
        sys.exit(f"✗ {clips} tiene clips que no puso este script ({', '.join(sorted(ajenos)[:3])}): usa una carpeta nueva")
    if recortes.exists() and unir._huella(recortes) != marca.get("recortes") and not rehacer:
        sys.exit("✗ Este video ya se editó en el Editor y armarlo otra vez borraría esos cambios. Si el usuario lo quiere así, "
                 "repite con --rehacer")
    for nombre in suyos:
        f = destino / nombre
        if f.resolve().is_relative_to(destino.resolve()):
            f.unlink(missing_ok=True)


def banda_de(partes: list[Parte]) -> list[dict] | None:
    """El `banda.json` de cada parte, si con ellos se puede componer una sola música para el largo. Si alguna trae otro sonido, una
    pista propia o la suya cambiada en el Editor, nada: se respeta lo de cada una."""
    pedidas = []
    for parte in partes:
        pide = comun.leer_json(parte.carpeta / BANDA, {})
        suyas = [a for a in parte.lista("audios") if not a.get("origenClip")]
        if suyas != comun.leer_json(parte.carpeta / "revision" / BANDA, []) or any(m.get("pista") for m in pide.get("musica") or []):
            return None
        pedidas.append(pide if suyas else {})
    if not any(pedidas):
        return None
    try:
        import numpy  # noqa: F401
    except ModuleNotFoundError:
        return None
    return pedidas


def juntar_bandas(pedidas: list[dict], partes: list[Parte], planes: list[list[dict]], nombres: list[dict[str, str]]) -> dict:
    """Los tramos y los golpes de todas, con las escenas del largo. Un tono que sigue en el capítulo siguiente no se corta."""
    musica, golpes = [], []
    for pide, parte, bloques, nuevo in zip(pedidas, partes, planes, nombres):
        quedan = en_orden(bloques)
        todas = en_orden(montaje({**parte.doc, "clips": parte.clips}, parte.rutas, parte.fin))
        tramos = {m["desde"]: m["tono"] for m in pide.get("musica") or []}
        tono = "ninguno"
        for c in todas:
            tono = tramos.get(c, tono)
            if c in quedan and tono != (musica[-1]["tono"] if musica else None):
                musica.append({"desde": nuevo[c], "tono": tono})
        golpes += [nuevo[c] for c in pide.get("golpes") or [] if c in quedan]
    return {"musica": musica, "golpes": golpes, **({} if any(p and p.get("ambiente") is not False for p in pedidas) else {"ambiente": False})}


def armar(destino: Path, rehacer: bool) -> None:
    larga = comun.leer_json(destino / LARGA, None)
    if not isinstance(larga, dict) or not isinstance(larga.get("partes"), list):
        sys.exit(f"✗ No hay un {LARGA} que se pueda leer en {destino}: empieza por `larga.py nueva`")
    pedidas = larga["partes"]
    malas = [] if not titulo_mal(larga.get("titulo")) else [f"{LARGA}: falta el `titulo` del video"]
    for n, p in enumerate(pedidas, 1):
        if titulo_mal(p.get("titulo")):
            malas.append(f"{LARGA}: el capítulo {n} necesita un `titulo` que diga qué pasa, no «{p.get('titulo') or ''}»")
    titulos = [" ".join(str(p.get("titulo") or "").split()) for p in pedidas]
    if repetidos := {t for t in titulos if t and titulos.count(t) > 1}:
        malas.append(f"{LARGA}: hay capítulos con el mismo título: {', '.join(sorted(repetidos))}")
    para(malas)
    partes = leer_partes(destino, [destino / p["carpeta"] for p in pedidas])
    formato = formato_de(partes[0])

    alturas = [p.get("y", ROTULO["y"][formato]) for p in pedidas]
    para([f"{LARGA}: la `y` del título {n} va de 0.05 (arriba) a 0.95" for n, y in enumerate(alturas, 1)
          if not isinstance(y, (int, float)) or not 0.05 <= y <= 0.95])

    # Todo se lee y se mide antes de escribir nada.
    planes = []
    for parte, p in zip(partes, pedidas):
        todos = montaje({**parte.doc, "clips": parte.clips}, parte.rutas, parte.fin)
        fuera = set(p.get("fuera") or [])
        if raros := fuera - {b["clip"] for b in todos}:
            malas.append(f"{LARGA}: {parte.nombre} no tiene {', '.join(sorted(raros))}")
        quedan = [b for b in todos if b["clip"] not in fuera]
        if not quedan:
            malas.append(f"{LARGA}: de {parte.nombre} no queda ninguna escena")
        planes.append(quedan)
    para(malas)
    suenan = [volumen_de(p, b, p.clips) for p, b in zip(partes, planes)]
    sube = ganancias(suenan)
    quedan_en = [v + 20 * math.log10(g) for v, g in zip(suenan, sube) if v is not None]
    for p, v, g in zip(partes, suenan, sube):
        if v is not None and max(quedan_en) - v - 20 * math.log10(g) > 1:
            print(f"· Aviso: {p.nombre} está grabada muy bajo y seguirá sonando menos que las demás: óyela")

    bandas = banda_de(partes)
    borrar_lo_de_antes(destino, rehacer)
    for d in ("clips", "revision/voz", "voces", "cuadros"):
        (destino / d).mkdir(parents=True, exist_ok=True)
    escritos: list[str] = []

    def copiar(de: Path, a: str) -> Path:
        (destino / a).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(de, destino / a)
        escritos.append(a)
        return destino / a

    clips: dict[str, dict] = {}
    rutas: dict[str, Path] = {}
    fuentes, orden, oidos, voces = [], [], {}, {}
    nombres: list[dict[str, str]] = []
    cuantas = sum(len({b["clip"] for b in bs if unir.ID_ESCENA.match(b["clip"])}) for bs in planes)
    cifras, va = max(2, len(str(cuantas + 1))), 0
    for n, (parte, bloques, gana) in enumerate(zip(partes, planes, sube), 1):
        nuevo: dict[str, str] = {}
        ids = en_orden(bloques)
        # Primero los clips con archivo y luego las copias, que nombran al suyo aunque ese no salga.
        necesarios = dict.fromkeys(c if c in parte.rutas else parte.clips[c]["fuente"] for c in ids)
        for c in necesarios:
            if unir.ID_ESCENA.match(c):
                va += 1
                nuevo[c] = f"esc-{va:0{cifras}d}"
                rutas[nuevo[c]] = copiar(parte.rutas[c], f"clips/{nuevo[c]}.mp4")
                cuadro = next((f for e in ("jpg", "png") if (f := parte.carpeta / "cuadros" / f"{c}.{e}").is_file()), None)
                if cuadro:
                    copiar(cuadro, f"cuadros/{nuevo[c]}{cuadro.suffix}")
            else:
                nuevo[c] = f"c{n}-{c}"
                f = next(x for x in parte.lista("fuentes") if x.get("id") == c)
                a = f"medios/{n:02d}/{parte.rutas[c].name}"
                rutas[nuevo[c]] = copiar(parte.rutas[c], a)
                fuentes.append({**f, "id": nuevo[c], "ruta": a})
            if lineas := parte.lineas_tts(c):
                suyas = []
                for x in lineas:
                    quien = x["quien"] if voces.get(x["quien"], x["voz"]) == x["voz"] else f"{x['quien']} ({n})"
                    voces[quien] = x["voz"]
                    suyas.append({"quien": quien, "texto": x["texto"]})
                    wav = voz_tts._wav_para(Path("revision/voz"), nuevo[c], x["voz"], x["texto"]).as_posix()
                    copiar(x["wav"], wav)
                guardar_json(destino / "voces" / f"{nuevo[c]}.json", suyas)
                escritos.append(f"voces/{nuevo[c]}.json")
                for cola in ("mp4", "json"):
                    if (hecho := parte.carpeta / "revision" / f"{c}-voz.{cola}").is_file():
                        copiar(hecho, f"revision/{nuevo[c]}-voz.{cola}")
            if not unir.es_imagen(parte.rutas[c]) and (c in parte._oidos or parte.doc.get("subtitulos") is None):
                segs, fin = parte.oir(c)
                oidos[nuevo[c]] = {"huella": unir._huella(rutas[nuevo[c]]), "segmentos": segs, "fin": fin}
        nuevo.update({c: f"c{n}-{c}" for c in ids if c not in nuevo})
        for c in dict.fromkeys([*necesarios, *ids]):
            r = {k: v for k, v in (parte.clips.get(c) or {}).items()}
            if "fuente" in r:
                r["fuente"] = nuevo[r["fuente"]]
            if c not in ids:  # el original de una copia, que no sale
                r["quita"] = [[0, unir.duracion(parte.rutas[c])]]
            if not float(r.get("hasta") or 0) > 0:
                r["hasta"] = round(2.0 if r.get("congelarEn") is not None else parte.fin(c if c in parte.rutas else r_fuente(parte, c)), 4)
            if gana != 1.0:
                vol = r.get("volumen")
                r["volumen"] = round(min(2.0, (1.0 if vol is None else float(vol)) * gana), 2)
            clips[nuevo[c]] = r
        orden += [nuevo[c] for c in ids]
        c = bloques[-1]["clip"]
        ultimo, cierra = clips[nuevo[c]], n == len(partes)
        if c in parte.rutas and ultimo.get("congelarEn") is None and not float((parte.clips.get(c) or {}).get("hasta") or 0) > 0:
            ultimo["hasta"] = round(min(unir.duracion(parte.rutas[c]), ultimo["hasta"] + (CIERRE if cierra else RESPIRO)), 4)
            if cierra:
                ultimo.setdefault("fadeOut", APAGA)
        if not cierra and ultimo.get("transicion") not in unir.TRANSICIONES:
            ultimo.update(FUNDIDO)
        nombres.append(nuevo)
    doc = {"version": 2, "clips": clips, "orden": orden}
    linea = montaje(doc, rutas, lambda c: sys.exit(f"✗ {c} no dice dónde acaba"))

    audios, textos, imagenes, efectos, subtitulos, inicios = [], [], [], [], [], []
    desde = 0
    for n, (parte, viejos, nuevo, gana, titulo) in enumerate(zip(partes, planes, nombres, sube, titulos), 1):
        propios = linea[desde:desde + len(viejos)]
        desde += len(viejos)
        inicios.append(propios[0]["S"])
        todos = montaje({**parte.doc, "clips": parte.clips}, parte.rutas, parte.fin)
        textos.append({"id": f"capitulo-{n}", "texto": titulo, "desde": round(propios[0]["S"] + ROTULO["entra"], 2),
                       "hasta": round(min(propios[0]["S"] + ROTULO["entra"] + ROTULO["dura"], final(propios)), 2), "plantilla": "etiqueta", "fuente": "playfair",
                       "animacion": "fade", "x": ROTULO["x"], "y": alturas[n - 1], "tamano": ROTULO["tamano"][formato]})
        archivo = medio_de(parte, nuevo, n, copiar)
        for lista, clave in ((textos, "textos"), (imagenes, "imagenes"), (efectos, "efectos")):
            for x in parte.lista(clave):
                if clave == "textos" and solo_numera(str(x.get("texto") or "")):
                    continue
                if en := pasar(viejos, propios, float(x.get("desde") or 0), float(x.get("hasta") or 0)):
                    lista.append({**x, "id": f"c{n}-{x.get('id')}", "desde": en[0], "hasta": en[1],
                                  **({"src": archivo(x["src"])} if clave == "imagenes" else {})})
        for a in parte.lista("audios"):
            if bandas and not a.get("origenClip"):
                continue
            if not isinstance(a.get("src"), str) or (a.get("origenClip") and a["origenClip"] not in nuevo):
                continue
            if (x := audio_en(parte, a, viejos, propios, final(todos))) is not None:
                origen = {"origenClip": nuevo[a["origenClip"]]} if a.get("origenClip") else {}
                audios.append({**x, **origen, "id": f"c{n}-{a.get('id')}", "src": archivo(a["src"]),
                               "volumen": round(min(2.0, float(a.get("volumen", 1)) * gana), 2)})
        if isinstance(parte.doc.get("subtitulos"), list):
            subs = parte.lista("subtitulos")
        else:
            subs = unir.subtitulos_de_clips(todos, {b["clip"]: parte.oir(b["clip"] if b["clip"] in parte.rutas else r_fuente(parte, b["clip"]))[0]
                                                    for b in todos if b["normal"]})
        for s in subs:
            ancla = s.get("ancla") if isinstance(s.get("ancla"), dict) else None
            if ancla:
                if ancla.get("clip") in nuevo:
                    subtitulos.append({**s, "id": f"c{n}-{s.get('id')}", "ancla": {**ancla, "clip": nuevo[ancla["clip"]]}})
            elif en := pasar(viejos, propios, float(s.get("inicio") or 0), float(s.get("fin") or 0)):
                corre = en[0] - en[2] - float(s.get("inicio") or 0)
                subtitulos.append({**s, "id": f"c{n}-{s.get('id')}", "inicio": en[0], "fin": en[1], **({"palabras": [
                    {**w, "s": round(w["s"] + corre, 3), "e": round(w["e"] + corre, 3)} for w in s["palabras"]]} if s.get("palabras") else {})})
    doc.update({"formato": formato, "textos": textos, "subtitulos": unir.proyectar_subtitulos(subtitulos, linea)})
    for clave, hay in (("fuentes", fuentes), ("audios", audios), ("imagenes", imagenes), ("efectos", efectos)):
        if hay:
            doc[clave] = hay
    # El estilo de los subtítulos y el preset de exportación, los de la primera parte que los tenga: el video es uno solo.
    for clave in ("subEstilo", "exportar"):
        if suyo := next((p.doc[clave] for p in partes if isinstance(p.doc.get(clave), dict)), None):
            doc[clave] = suyo

    if voces:
        guardar_json(destino / "voces" / "personajes.json", voces)
        escritos.append("voces/personajes.json")
    if oidos:
        guardar_json(destino / "revision" / unir.TRANSCRIPCIONES, oidos, indent=None, salto=False)
    guardar_json(destino / "recortes.json", doc)
    elenco = {**comun.elenco_de(partes[0].carpeta), "aspecto_fijo": True}
    guardar_json(destino / "elenco.json", elenco)
    escribir_guion(destino, larga["titulo"], titulos, partes, nombres)
    guardar_json(destino / LARGA, {**larga, "partes": [{**p, "titulo": t, "clips": [m[c] for c in en_orden(b)]}
                                                       for p, t, m, b in zip(pedidas, titulos, nombres, planes)]}, indent=2)
    if bandas:
        guardar_json(destino / BANDA, juntar_bandas(bandas, partes, planes, nombres), indent=2)
        # Aparte y no con un import: `banda.py` ya importa este.
        r = subprocess.run([sys.executable, "-I", "-B", "-X", "utf8", str(Path(__file__).resolve().parent / "banda.py"), "--en", str(destino), "--rehacer"],
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode:
            sys.exit(f"✗ No se pudo componer la música del largo:\n{r.stderr[-1500:].strip()}")
        escritos += [BANDA, f"revision/{BANDA}", *(f"audio/{f.name}" for f in (destino / "audio").glob("banda-*.wav"))]
    guardar_json(destino / "revision" / MARCA, {"recortes": unir._huella(destino / "recortes.json"), "archivos": escritos})
    total = final(linea)
    print(f"✓ {len(partes)} capítulos, {len(orden)} escenas, {int(total) // 60}:{int(total) % 60:02d}, {formato}")
    for t, s, g, p in zip(titulos, inicios, sube, partes):
        print(f"  {int(s) // 60}:{int(s) % 60:02d} {t} ({p.nombre}" + (f", volumen ×{g:g})" if g != 1.0 else ")"))
    print(f"Ahora: python -I -B -X utf8 {(comun.BASE / 'unir.py').as_posix()} {destino.resolve().name} --en \"{destino.resolve().as_posix()}\" "
          f"--estilo {destino.resolve().parent.name} --formato {formato}")


def r_fuente(parte: Parte, copia: str) -> str:
    return parte.clips[copia]["fuente"]


def solo_numera(texto: str) -> bool:
    """«Parte 2», «Continuará»: en el largo lo dice el título del capítulo."""
    limpio = " ".join(palabras_de(texto))
    return bool(re.fullmatch(NUMERO, limpio) or re.fullmatch(ANUNCIO, limpio))


def medio_de(parte: Parte, nuevo: dict[str, str], n: int, copiar):
    """Dónde queda en el largo el archivo que nombra un audio o una imagen: el clip ya copiado, o su copia en `medios/`."""
    hechos: dict[Path, str] = {}

    def archivo(src: str) -> str:
        ruta = (parte.carpeta / src).resolve()
        for viejo, id_ in nuevo.items():
            if viejo in parte.rutas and ruta == parte.rutas[viejo].resolve():
                return f"clips/{id_}.mp4" if unir.ID_ESCENA.match(viejo) else f"medios/{n:02d}/{parte.rutas[viejo].name}"
            if ruta == (parte.carpeta / "revision" / f"{viejo}-voz.mp4").resolve():
                return f"revision/{id_}-voz.mp4"
        if ruta not in hechos:
            if not ruta.is_file():
                sys.exit(f"✗ {parte.nombre}: falta {src}, que suena o se ve en su montaje")
            libre, k = f"medios/{n:02d}/{ruta.name}", 2
            while libre in hechos.values():
                libre, k = f"medios/{n:02d}/{k}-{ruta.name}", k + 1
            copiar(ruta, libre)
            hechos[ruta] = libre
        return hechos[ruta]

    return archivo


def audio_en(parte: Parte, a: dict, viejos: list[dict], nuevos: list[dict], acaba: float) -> dict | None:
    """Una pista de audio en el largo. La música de una parte no pasa de su capítulo: ahí se apaga."""
    inicio, fin, en = (float(a.get(k) or 0) for k in ("inicio", "fin", "en"))
    vel = max(0.25, min(4.0, float(a.get("velocidad") or 1)))
    if a.get("origenClip") and fin <= inicio:  # sigue los tramos de su clip: la pone unir.py
        return {**a}
    ruta = (parte.carpeta / a["src"]).resolve()
    if fin <= inicio:
        fin = unir.duracion(ruta) if ruta.is_file() else inicio + acaba
    suena = (fin - inicio) / vel
    puesto = pasar(viejos, nuevos, en, min(en + suena, acaba))
    if not puesto:
        return None
    dura = min(puesto[1] - puesto[0], suena - puesto[2])
    # La música que llega al final sigue con la última cara, si su archivo tiene con qué.
    queda = final(nuevos) - JUSTO - puesto[0] - dura
    if not a.get("origenClip") and not a.get("reversa") and en + suena >= final(viejos) - 0.1 and queda > 0.05 and ruta.is_file():
        mas = max(0.0, min(queda, (unir.duracion(ruta) - fin) / vel))
        dura, suena = dura + mas, suena + mas
    x = {**a, "en": puesto[0]}
    if a.get("reversa"):
        x.update(inicio=round(fin - (puesto[2] + dura) * vel, 3), fin=round(fin - puesto[2] * vel, 3))
    else:
        x.update(inicio=round(inicio + puesto[2] * vel, 3), fin=round(inicio + (puesto[2] + dura) * vel, 3))
    if puesto[2] + dura < suena - 0.05:
        x["fadeOut"] = max(float(a.get("fadeOut") or 0), min(unir.FUNDIDO_AL_FINAL, dura / 2))
    if puesto[2] > 0.05 and not a.get("origenClip"):  # empezada: que no entre a mitad de una nota
        x["fadeIn"] = max(float(a.get("fadeIn") or 0), min(0.4, dura / 2))
    return x


def escribir_guion(destino: Path, titulo: str, titulos: list[str], partes: list[Parte], nombres: list[dict[str, str]]) -> None:
    lineas = [f"# {titulo}", ""]
    for n, (t, parte, nuevo) in enumerate(zip(titulos, partes, nombres), 1):
        lineas += [f"## {n}. {t}", "", f"De `{parte.nombre}`.", ""]
        lineas += [f"- {id_} ({c}): {comun.linea_de(parte.carpeta, c) or 'sin voz'}" for c, id_ in nuevo.items() if c in parte.rutas]
        lineas.append("")
    (destino / "guion.md").write_text("\n".join(lineas), encoding="utf-8", newline="\n")


# ---------- capitulos ----------

def capitulos(destino: Path) -> None:
    larga = comun.leer_json(destino / LARGA, {})
    if not larga.get("partes") or not all(p.get("clips") for p in larga["partes"]):
        sys.exit("✗ Este video aún no está armado: corre `larga.py armar`")
    parte = Parte(destino.resolve())
    linea = montaje({**parte.doc, "clips": parte.clips}, parte.rutas, parte.fin)
    total, entradas, avisos = final(linea), [], []
    for p in larga["partes"]:
        suyos = [b["S"] for b in linea if b["clip"] in p["clips"]]
        if suyos:
            entradas.append((min(suyos), p["titulo"]))
        else:
            avisos.append(f"de «{p['titulo']}» ya no queda ninguna escena: sale de los capítulos")
    if entradas != sorted(entradas):
        avisos.append("los capítulos cambiaron de orden en el Editor")
        entradas.sort()
    avisos += cap.escribir(destino, entradas, larga["titulo"], total)
    hechos = sorted((destino / "out").glob(f"*-{destino.resolve().name}.mp4"), key=lambda f: f.stat().st_mtime)
    if hechos and not math.isclose(unir.duracion(hechos[-1]), total, abs_tol=0.5):
        avisos.append(f"{hechos[-1].name} dura {unir.duracion(hechos[-1]):.1f} s y el montaje de ahora {total:.1f}: vuelve a correr unir.py")
    print(f"✓ {destino / 'capitulos.txt'}\n" + (destino / "capitulos.txt").read_text(encoding="utf-8"), end="")
    for x in avisos:
        print(f"· Aviso: {x}")


def main() -> None:
    sys.stderr.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ordenes = p.add_subparsers(dest="orden", required=True)
    una = ordenes.add_parser("nueva")
    una.add_argument("carpeta", type=Path)
    una.add_argument("partes", type=Path, nargs="+")
    una.add_argument("--titulo", required=True)
    una = ordenes.add_parser("armar")
    una.add_argument("carpeta", type=Path)
    una.add_argument("--rehacer", action="store_true")
    ordenes.add_parser("capitulos").add_argument("carpeta", type=Path)
    a = p.parse_args()
    if a.orden == "nueva":
        nueva(a.carpeta, a.partes, a.titulo)
    elif a.orden == "armar":
        armar(a.carpeta, a.rehacer)
    else:
        capitulos(a.carpeta)


if __name__ == "__main__":
    main()
