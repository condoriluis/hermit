"""
El video de datos animados, del proyecto a `out/datos-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal]
                                                  [--nombre <n>] [--imagenes chatgpt|gemini|"<modelo de Flow>"]

`--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit; sin ella, el directorio actual.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada uno):
- `datos.json`: las tablas, cada una con su unidad, su fecha y su fuente. Lo primero que se hace.
- `guion.md`: lo que dice la voz.
- `momentos.json`: qué se ve en cada palabra: la forma, su tabla y el hallazgo que dice el título.
- `fuentes/voz/*.wav` (VOZ.md de video-base) y, si quiere, `public/musica.mp3` o `.wav`.

`--revisa` lo comprueba todo en un segundo, sin red ni voz: datos sin fuente, unidades mezcladas, cifras del guion o de
la pantalla que no están en los datos, textos que no caben, formas que no van con sus datos y tramos quietos. El resto
(la voz, el montaje, el sonido, el render, la portada y la hoja) se cronometra en `revision/tiempos.json`.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "components"))
import candado  # noqa: E402
import cifras  # noqa: E402
import declaracion  # noqa: E402
import director  # noqa: E402
import letras  # noqa: E402
import mapa  # noqa: E402
import montaje  # noqa: E402
import monetizar  # noqa: E402
import plantilla  # noqa: E402
import tablas  # noqa: E402
import variedad  # noqa: E402
from comp import FPS  # noqa: E402
from disco import guardar_json  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from momentos import (Reloj, anclar, busca, con_imagenes, errores_mojibake, esperar_portada, hoja, leer, opcion,  # noqa: E402
                      palabras_de, parar, pedir_portada, segmentos_de, texto_guion, tiempos_de_escenas)
from narracion import corregir  # noqa: E402
from pistas import a_public, duracion_wav, ganancia_musica  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
SFX = SKILL / "sfx"
MUSICA = 0.08
# Lo que el video sigue tras la última palabra, para leer el último dato.
RESPIRO = 0.8
# Lo que tarda una voz en decir una palabra, para estimar los tramos antes de que exista.
POR_PALABRA = 1 / 2.7
# Lo menos que dura un periodo de una carrera: las filas se mueven 0,4 s y el resto están quietas para leerse.
POR_PERIODO = 0.6
MUSICAS = ("public/musica.mp3", "musica.mp3", "public/musica.wav")
# Cómo se ve cada aspecto, para la portada con IA.
MUNDO = {"noche": "a deep navy night background with a subtle dot grid, one glowing orange bar among grey-blue ones, bold grotesque lettering",
         "papel": "a pale sage paper background, one plum bar among soft grey ones, a thin rule, bold serif lettering",
         "vivo": "a flat warm yellow background, one royal blue bar among darker yellow ones, chunky black lettering",
         "mundo": "a bright 3D miniature of a {lugar} seen from above, with rows of identical everyday objects and a giant golden number standing among them, chunky cream lettering"}


def quietos(tramos: list, guion: list[str]) -> list[str]:
    """Lo que, con lo que dice el guion encima, se quedaría en pantalla demasiado, o pasaría sin dar tiempo a leerlo."""
    momentos = [mo for tr in tramos for mo in tr]
    lugar, va = [], 0
    for mo in momentos:
        i = busca(guion, mo["palabra"], int(mo.get("vez") or 1), 0 if mo.get("vez") else va)
        if i < 0:
            return []
        lugar.append(i)
        va = i + 1
    segundos = lambda k: ((lugar[k + 1] if k + 1 < len(lugar) else len(guion)) - (lugar[k] if k else 0)) * POR_PALABRA
    fuera, k = [], 0
    for tr in tramos:
        g, suyos, k = tr[0]["g"], range(k, k + len(tr)), k + len(tr)
        if g["forma"] != "ranking" or not g["corre"]:
            continue
        # Lo que dura cada periodo de una carrera, contando solo los momentos en que los datos avanzan.
        p, van, s = g["desde"], 0, 0.0
        if all(mo.get("meta") is None for mo in tr):
            van, s = len(g["tabla"]["periodos"]) - 1 - p, sum(map(segundos, suyos))
        for i, mo in zip(suyos, tr):
            if mo.get("meta") not in (None, p):
                van, s, p = van + mo["meta"] - p, s + segundos(i), mo["meta"]
        if van and s / van < POR_PERIODO:
            fuera.append(f"momento {suyos[0] + 1} («{tr[0]['palabra']}»): la carrera pasa {van} periodos en unos {s:.0f} s y no da "
                         f"tiempo a leerla: dale más guion ({POR_PERIODO} s por periodo) o usa una tabla con menos periodos")
    for k, mo in enumerate(momentos):
        fin = lugar[k + 1] if k + 1 < len(lugar) else len(guion)
        s = (fin - (lugar[k] if k else 0)) * POR_PALABRA
        forma = mo["g"]["forma"]
        if forma in ("cifra", "tarjeta") and s > 9:
            fuera.append(f"momento {k + 1} («{mo['palabra']}»): la {forma} se quedaría unos {s:.0f} s quieta. "
                         "Hasta 8: pon otra forma en medio")
        # Una cifra nueva en el mismo letrero se lee de un golpe.
        elif s < (0.6 if mo.get("cambio") else 1.6) and "g" in mo and mo is not momentos[-1]:
            fuera.append(f"momento {k + 1} («{mo['palabra']}»): dura unos {s:.1f} s y no da tiempo a leerlo: júntalo con el siguiente")
    return fuera


def comprobar(raiz: Path, formato: str | None) -> tuple[dict, list, dict, str]:
    """Todo lo que se puede saber sin voz: para con cada cosa que falla, agrupada por su archivo."""
    tabs, malas = tablas.leer(raiz)
    parar(malas, "datos.json")
    if not (raiz / "guion.md").exists():
        sys.exit("✗ Falta guion.md en la raíz del proyecto.")
    doc = leer(raiz)
    if not isinstance(doc, dict):
        sys.exit("✗ momentos.json no es un objeto: lleva `aspecto`, `portada_titulo` y `momentos`.")
    formato = formato or doc.get("formato", "vertical")
    errores = errores_mojibake(doc)
    errores += monetizar.mal_escrito(doc)
    if formato not in FORMATOS:
        errores.append(f"formato «{formato}»: va \"vertical\" u \"horizontal\"")
        formato = "vertical"
    paises = mapa.paises() if any(isinstance(m, dict) and m.get("forma") in ("mapa", "relieve") for m in doc.get("momentos") or []) else {}
    tramos, malos = montaje.preparar(doc, tabs, paises, formato == "vertical")
    errores += malos
    guion = texto_guion(raiz)
    dichas = palabras_de(guion)
    momentos = [mo for tr in tramos for mo in tr]
    if not malos:
        errores += anclar(momentos, dichas, "el guion")[1]
        errores += quietos(tramos, dichas)
    idioma = doc.get("idioma", "es-419")
    if idioma in director.FIJOS:
        textos = [("el guion", guion)] + montaje.textos_de(doc, tramos)
        errores += cifras.errores_de(textos, tabs, doc.get("cuentas") or [], idioma, montaje.contadas(tramos))
    parar(errores)
    if doc.get("aspecto") == "mundo":
        parar(sin_estorbos(raiz, de_ensayo(doc, tramos, paises, formato, guion.split()), [tr[0]["palabra"] for tr in tramos]))
    return doc, tramos, paises, formato


ESTORBOS = {"cara": "el subtítulo pasa por la cara de alguien", "manos": "el subtítulo pasa por las manos de alguien",
            "cifra": "el subtítulo tapa una cifra", "titulo": "el título tapa una cifra", "repetido": "dos planos seguidos son el mismo encuadre",
            "largo": "el mismo encuadre se queda más de tres segundos"}


def sin_estorbos(raiz: Path, edicion: dict, palabras: list[str]) -> list[str]:
    """Lo que se encima en las escenas del mundo, medido con sus cámaras (`estorbos.mjs`). Sin los módulos del proyecto, nada."""
    if not edicion.get("mundo") or not (raiz / "node_modules").exists():
        return []
    with tempfile.TemporaryDirectory() as tmp:
        cual = Path(tmp) / "edicion.json"
        guardar_json(cual, {k: edicion[k] for k in ("mundo", "ancho", "alto", "duracion")})
        r = subprocess.run(["node", str(SKILL / "scripts" / "estorbos.mjs"), str(cual)], cwd=raiz, capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        print(f"· Aviso: no se pudo medir lo que se encima: {r.stderr.strip()[-300:]}")
        return []
    tomas = edicion["mundo"]["tomas"]
    return [f"momento de «{palabras[e['toma']]}», plano {e['plano'] + 1} de {len(tomas[e['toma']]['planos'])}: {ESTORBOS[e['que']]}"
            + (": acorta lo que se dice ahí, o nombra otra fila o enfócala con otro momento" if e["que"] in ("largo", "repetido") else
               f" (por {e['cuanto']} px): acorta su título, o cambia su `gesto` o su `forma`")
            for e in json.loads(r.stdout)]


def de_ensayo(doc: dict, tramos: list, paises: dict, formato: str, guion: list[str]) -> dict:
    """La edición como saldría con una voz de velocidad normal, para medirla antes de tenerla."""
    palabras = [{"word": p, "start": i * POR_PALABRA, "end": (i + 0.9) * POR_PALABRA} for i, p in enumerate(guion)]
    segmentos = [{"start": 0.0, "end": len(guion) * POR_PALABRA, "text": " ".join(guion), "words": palabras}]
    total = len(guion) * POR_PALABRA + RESPIRO
    momentos = [mo for tr in tramos for mo in tr]
    escenas = tiempos_de_escenas([{k: mo[k] for k in ("palabra", "vez") if k in mo} for mo in momentos], segmentos, total, de="momentos.json")
    return director.componer(doc, tramos, escenas, palabras_tiempo(segmentos, 0), *FORMATOS[formato], total, paises)[0]


def buscar_voz(raiz: Path) -> Path | None:
    """La voz del proyecto: la más nueva de fuentes/voz/."""
    return max((raiz / "fuentes" / "voz").glob("*.wav"), key=lambda p: p.stat().st_mtime, default=None)


def huella(doc: dict) -> dict:
    """Cómo es un video de este estilo, para no repetir el de al lado (`variedad.avisos`). Un momento sin `forma` sigue en la
    gráfica de antes."""
    return {"aspecto": doc.get("aspecto", "noche"), "orden": [m["forma"] for m in doc["momentos"] if m.get("forma")]}


def pistas(raiz: Path, voz: Path, golpes: list, total: float) -> dict:
    """El bloque `sonido` de edicion.json: las pistas del monitor en vivo y de la línea de tiempo. El video final no las
    usa (su audio es la mezcla de `audio`), pero llevan los mismos tiempos y volúmenes."""
    fin = round(total * FPS)
    rel = a_public(voz, "voz", raiz)
    largo = lambda r: round(duracion_wav(raiz / "public" / r) * FPS)
    fuera: dict = {"voz": {"src": rel, "desde": 0, "hasta": min(fin, largo(rel)), "volumen": 1.0}}
    musica = next((raiz / p for p in MUSICAS if (raiz / p).exists()), None)
    if musica:
        fuera["musica"] = {"src": a_public(musica, "musica", raiz), "desde": 0, "hasta": fin, "volumen": MUSICA,
                           "ganancia": ganancia_musica(raiz / "public" / rel, 0.0, total, fundido_in=1.5, fundido_out=2.5)}
    fuera["sfx"] = []
    for t, s, v in golpes:
        r = a_public(SFX / f"{s}.wav", s, raiz)
        desde = round(t * FPS)
        fuera["sfx"].append({"src": r, "desde": desde, "hasta": min(fin, desde + max(1, largo(r))), "volumen": v})
    return fuera


def audio(raiz: Path, voz: Path, golpes: list, total: float) -> Path:
    """La voz con los golpes del montaje y la música debajo (que se aparta cuando hablan), a −14 LUFS: `public/sonido.wav`."""
    musica = next((raiz / p for p in MUSICAS if (raiz / p).exists()), None)
    sonidos = sorted({s for _, s, _ in golpes})
    entradas = ["-i", str(voz)]
    for s in sonidos:
        entradas += ["-i", str(SFX / f"{s}.wav")]
    como = "aformat=channel_layouts=stereo,aresample=48000"
    # La voz se alarga con silencio hasta el fin del video: el sonido y la imagen acaban a la vez.
    partes, juntas = [f"[0:a]{como},apad=whole_dur={total:.3f}" + (",asplit=2[voz][llave]" if musica else "[voz]")], ["[voz]"]
    for i, s in enumerate(sonidos):
        suyos = [(t, v) for t, q, v in golpes if q == s]
        partes.append(f"[{i + 1}:a]{como},asplit={len(suyos)}" + "".join(f"[s{i}_{k}]" for k in range(len(suyos))))
        for k, (t, v) in enumerate(suyos):
            partes.append(f"[s{i}_{k}]adelay={round(t * 1000)}:all=1,volume={v}[h{i}_{k}]")
            juntas.append(f"[h{i}_{k}]")
    if musica:
        entradas += ["-stream_loop", "-1", "-i", str(musica)]
        partes.append(f"[{len(sonidos) + 1}:a]{como},volume={MUSICA},afade=t=in:st=0:d=1.5,"
                      f"afade=t=out:st={max(0.0, total - 2.5):.3f}:d=2.5[cama]")
        partes.append("[cama][llave]sidechaincompress=threshold=0.005:ratio=12:attack=0.01:release=0.8:makeup=1[musica]")
        juntas.append("[musica]")
    filtro = ";".join(partes) + ";" + "".join(juntas) + f"amix=inputs={len(juntas)}:duration=first:normalize=0[a]"
    mezcla, salida = raiz / "revision" / "mezcla.wav", raiz / "public" / "sonido.wav"
    ffmpeg(*entradas, "-filter_complex", filtro, "-map", "[a]", "-t", f"{total:.3f}", str(mezcla))
    # --pico -1.4: deja sitio para lo que sube el AAC del final (~0,5 dB).
    subprocess.run(["node", str(BASE / "masterizar.mjs"), str(mezcla), str(salida), "--pico", "-1.4"], check=True)
    mezcla.unlink(missing_ok=True)
    return salida


def dibujar(raiz: Path, salida: Path, composicion: str, *mas: str) -> None:
    subprocess.run(["node", str(BASE / "render.cjs"), str(salida), f"--id={composicion}", "--muted", "--pixel-format=yuv420p",
                    "--color-space=bt709", *mas], cwd=raiz, check=True)


def calidad(edicion: dict) -> tuple[str, ...]:
    """Las opciones de `render.cjs` de un video del mundo: la escena en 3D va repartida entre varios navegadores."""
    return ("--navegadores=auto",) if edicion.get("mundo") else ()


def portada(raiz: Path, doc: dict, edicion: dict, ia: Path | None) -> Path:
    """`portada.png` (y su portada.json): la que hizo la IA si llegó, la que dejó el usuario, o la del estilo con sus datos."""
    png, ficha = raiz / "portada.png", raiz / "portada.json"
    vertical = edicion["alto"] > edicion["ancho"]
    try:
        nuestra = json.loads(ficha.read_text(encoding="utf-8")).get("de") == "datos-animados"
    except (OSError, ValueError):
        nuestra = False
    if ia:
        shutil.copy2(ia, png)
    elif png.exists() and not nuestra:
        return png  # la puso el usuario, o el agente a mano: se queda
    else:
        tmp = raiz / "out" / "_portada.mp4"
        dibujar(raiz, tmp, "Portada", "--crf=4", *(["--navegadores=1"] if edicion.get("mundo") else []))
        ffmpeg("-i", str(tmp), "-frames:v", "1", "-update", "1", str(png))
        tmp.unlink(missing_ok=True)
    aspecto = doc.get("aspecto", "noche")
    guardar_json(ficha, {"version": 1, "de": "datos-animados", "propuesto": edicion["portada"]["titulo"],
                         "fuente": f"public/assets/datos/fonts/{letras.ARCHIVO[letras.TITULAR[aspecto]]}",
                         "color": {"noche": "#f1f5fb", "papel": "#1c2320", "vivo": "#16130a", "mundo": "#fffaf0"}[aspecto]})
    if vertical:
        subprocess.run(["node", str(BASE / "portada.mjs"), str(raiz / "out" / f"{nombre_de(raiz)}.mp4"), str(png)], check=True)
    return png


_nombre: str | None = None


def nombre_de(raiz: Path) -> str:
    return "datos-" + (_nombre or re.sub(r"^datos-", "", raiz.name))


def main() -> None:
    global _nombre
    args = sys.argv[1:]
    en, formato, _nombre, imagenes = (opcion(args, o) for o in ("--en", "--formato", "--nombre", "--imagenes"))
    revisa = "--revisa" in args
    if [a for a in args if a != "--revisa"]:
        sys.exit(__doc__)
    if formato is not None and formato not in FORMATOS:
        sys.exit('--formato es "vertical" u "horizontal".')
    raiz = Path(en).resolve() if en else Path.cwd()
    # La carpeta de las skills no es un proyecto: el video no lo vería nadie.
    if raiz == SKILL.parent or SKILL.parent in raiz.parents:
        sys.exit(f"{raiz} es la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")
    doc, tramos, paises, formato = comprobar(raiz, formato)
    for aviso in variedad.avisos(raiz, "momentos.json", huella, {"aspecto": letras.TITULAR}):
        print(f"· Aviso: {aviso}")
    monetizar.comprobar(raiz, doc, formato == "vertical", respiro=RESPIRO)
    if revisa:
        print("✓ datos.json, guion.md y momentos.json bien: ya puedes generar la voz y lanzar hacer.py de fondo")
        return

    candado.tomar(raiz)
    try:
        hacer(raiz, doc, tramos, paises, *FORMATOS[formato], con_imagenes(raiz, imagenes))
    finally:
        candado.soltar(raiz)


def hacer(raiz: Path, doc: dict, tramos: list, paises: dict, ancho: int, alto: int, con: str) -> None:
    plantilla.renombrar(raiz)
    desde = time.time()
    reloj = Reloj(raiz)
    revision, out = raiz / "revision", raiz / "out"
    for d in (revision, out, raiz / "public"):
        d.mkdir(exist_ok=True)
    reloj.paso("voz…")
    voz = buscar_voz(raiz)
    if not voz:
        sys.exit("✗ Falta la voz en fuentes/voz/ (VOZ.md de video-base).")
    aspecto = doc.get("aspecto", "noche")
    ia = pedir_portada(raiz, con, doc["portada_titulo"], ("" if aspecto == "mundo" else "flat data-visualization poster, ")
                       + MUNDO[aspecto].replace("{lugar}", {"puerto": "harbor town", "ciudad": "city avenue", "campo": "countryside"}.get(doc.get("lugar"), "")),
                       tramos[0][0]["titulo"] or tramos[0][0].get("texto", ""), horizontal=ancho > alto,
                       idioma=doc.get("idioma", "es-419"))
    total = duracion(voz) + RESPIRO
    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, revision / "transcripcion.json", transcribir, reloj), doc.get("corrige"))

    reloj.paso("montaje…")
    momentos = [mo for tr in tramos for mo in tr]
    escenas = tiempos_de_escenas([{k: mo[k] for k in ("palabra", "vez") if k in mo} for mo in momentos], segmentos, total, de="momentos.json")
    edicion, golpes = director.componer(doc, tramos, escenas, palabras_tiempo(segmentos, 0), ancho, alto, total, paises,
                                         pie="datos.pie" in (raiz / "src" / "Datos.tsx").read_text(encoding="utf-8"))
    for aviso in sin_estorbos(raiz, edicion, [tr[0]["palabra"] for tr in tramos]):
        print(f"  aviso: {aviso}")
    for e, mo in zip(escenas, momentos):
        if mo["g"]["forma"] in ("cifra", "tarjeta") and e["t1"] - e["t0"] > 10:
            print(f"  aviso: «{mo['palabra']}» se queda {e['t1'] - e['t0']:.0f} s en pantalla: otra forma en medio la haría más viva")

    reloj.paso("sonido…")
    sonido = audio(raiz, voz, golpes, total)
    edicion["audio"] = f"sonido.wav?v={int(sonido.stat().st_mtime)}"
    edicion["sonido"] = pistas(raiz, voz, golpes, total)
    declaracion.escribir(raiz / "src" / "edicion.json", edicion)

    reloj.paso("render…")
    comprobar_disco(raiz)
    mudo, final = out / f"_{nombre_de(raiz)}-video.mp4", out / f"{nombre_de(raiz)}.mp4"
    dibujar(raiz, mudo, "Datos", *(calidad(edicion) or ("--concurrency=66%",)), "--crf=18", "--x264-preset=veryfast")
    ffmpeg("-i", str(mudo), "-i", str(sonido), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
           "-ar", "48000", "-movflags", "+faststart", str(final))
    mudo.unlink()

    reloj.paso("portada…")
    png = portada(raiz, doc, edicion, esperar_portada(raiz, ia, desde, "la que se dibuja con los datos"))
    reloj.paso("hoja…")
    laminas = [hoja(final, revision / "hoja.png"), png]
    # El proyecto entregado queda limpio: los temporales de Remotion ya sirvieron.
    shutil.rmtree(out / "tmp", ignore_errors=True)
    monetizar.comprobar(raiz, doc, alto > ancho, video=final)
    reloj.listo(final, laminas)


if __name__ == "__main__":
    main()
