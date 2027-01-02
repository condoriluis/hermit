"""comic_video.py — lo que `hacer.py` y `--revisa` hacen de otra manera cuando la historia lleva `"aspecto": "comic"` (COMIC.md).

    leer(PROYECTO, datos, dichas, indices, formato)   → (la dirección con los tiempos del guion, lo que va en letras)
    hacer(PROYECTO, leido, op)                        el video entero, desde la voz o, con `--muda`, antes de pedirla
"""
import json
import os
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.append(str(BASE))  # al final: esto lo importa hacer.py
sys.path.append(str(SKILL / "components"))
sys.path.append(str(SKILL / "scripts"))
import cambiados  # noqa: E402
import candado  # noqa: E402
import comic_letras  # noqa: E402
import comic_sonido  # noqa: E402
import declaracion  # noqa: E402
import entrega  # noqa: E402
import monetizar  # noqa: E402
import plantilla  # noqa: E402
from capitulos import VOZ, rango, voz_mal  # noqa: E402
from comic import FORMATOS, Direccion  # noqa: E402
from comic_dibujos import Dibujos, textura, Vacio  # noqa: E402
from comp import Comp  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, transcribir  # noqa: E402
from mezcla import mezclar  # noqa: E402
from momentos import (Reloj, anclar, con_imagenes, esperar_portada, hoja, palabras_de, pedir_portada,  # noqa: E402
                      segmentos_de, titulo_portada)
from narracion import corregir, la_voz, sonar  # noqa: E402
from partes import dibujar  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

# Lo que el video sigue tras la última palabra, para que el final respire.
RESPIRO = .7
HUMORES = tuple(comic_sonido.HUMORES)
MUNDO = ("Style: the cover of a classic adventure comic book: bold hand-inked outlines, flat vermilion red, mustard yellow, teal, navy and cream, halftone dots, "
         "dynamic diagonal composition; heavy rounded hand-lettered title in cream and mustard with a thick ink outline. A drawing, never a photograph.")


def parejas(texto: str) -> list[tuple[float, float, str]]:
    """Las palabras como si la voz leyera parejo, para revisar y ver el video sin ella."""
    crudas = [w for w in texto.split() if palabras_de(w)]
    largo = [max(2, len(w)) + (3 if w[-1] in ".?!…:" else 1 if w[-1] in ",;" else 0) for w in crudas]
    k, t, fuera = len(crudas) / VOZ / max(1, sum(largo)), .1, []
    for w, n in zip(crudas, largo):
        fuera.append((t, t + n * k * .95, w))
        t += n * k
    return fuera


def leer(proyecto: Path, datos: dict, texto: str, indices: list[int], formato: str) -> Direccion:
    palabras, dib = parejas(texto), Dibujos(proyecto, formato)
    dirige = lambda: Direccion(datos, dib, palabras, indices, palabras[-1][1] + RESPIRO if palabras else 1, formato)
    d = dirige()
    if d.usados and not dib.faltan(d.usados):
        # Con los dibujos ya hechos se recortan aquí: el sitio y el tamaño salen de lo que ocupa cada uno.
        try:
            dib.preparar(d.usados)
        except Vacio as e:
            d.errores.append(str(e))
            return d
        d = dirige()
    return d


def suyos_del_editor(d: Direccion) -> tuple[list[tuple[int, int, str, str]], dict]:
    """Cada dibujo, con un hueco para que el Editor lo cambie por el del usuario: uno por dibujo, aunque salga en varios planos.
    Una pieza recortada de otro no lleva el suyo. Devuelve sus filas, (desde, hasta, hueco, archivo), y los `huecos`."""
    nombres, filas, llenos = {textura(n): n for n in d.dib.dibujos}, [], set()
    for p in d.doc["planos"]:
        llenos |= {c["tex"] for c in p["capas"] if c["es"] == "fondo"}
        filas += [(p["f0"], p["f1"], t) for t in dict.fromkeys(c["tex"] for c in p["capas"]) if t in nombres]
    salen = list(dict.fromkeys(t for *_, t in filas))
    archivos = [d.dib.archivo(nombres[t]) for t in salen]
    usos = [{"tipo": "foto", "ref": f.relative_to(d.dib.proyecto).as_posix(), "lugar": "", "fuente": nombres[t], "archivo": f} for t, f in zip(salen, archivos)]
    ids, huecos = declaracion.huecos(usos)
    for t, id in zip(salen, ids):
        huecos[id] |= {"dibujo": t, "nombre": d.dib.nombre_de(nombres[t]), **({"lleno": True} if t in llenos else {})}
    de = dict(zip(salen, ids))
    return [(a, b, de[t], f"dibujos/{t}.png") for a, b, t in filas], huecos


def edicion(proyecto: Path, d: Direccion, titulo: str, portada_titulo: str, total: float, sonido: dict | None) -> None:
    """`src/edicion.json`: lo que dibuja Comic.tsx, con cada letra como una capa del Editor y cada dibujo como una fila que se cambia."""
    c = Comp(total, d.W, d.H, cid="cmc", editables=True)
    plano_en = lambda t: max(k for k, (a, _) in enumerate(d.tramos) if k == 0 or t * 30 >= a - .5)
    subs = comic_letras.subtitulos(d.palabras, d.formato, d.W, d.H, total, d.grandes, plano_en)
    for z, l in [*((20, l) for l in d.clips), *((40, l) for l in subs)]:
        c.clip(l["f0"] / 30, l["f1"] / 30, l["html"], z, pieza=l["pieza"])
    filas, c.huecos = suyos_del_editor(d)
    for a, b, hueco, src in filas:
        c.clip(a / 30, b / 30, f'<img{declaracion.marca_de(hueco)} src="{src}">', 1, pieza="material", hueco=hueco)
    for k, (m, (a, b)) in enumerate(zip(d.planos, d.tramos)):
        c.escena(f"{k + 1} · {m.get('palabra', '')}"[:40], a / 30, b / 30)
    antes = Path.cwd()
    os.chdir(proyecto)
    try:
        c.write("src/edicion.json", tokens="public/assets/historia/comic.css", audio="sonido.wav" if sonido else None, title=titulo, sonido=sonido)
    finally:
        os.chdir(antes)
    from disco import guardar_json
    archivo = proyecto / "src" / "edicion.json"
    doc = json.loads(archivo.read_text(encoding="utf-8"))
    # La portada de respaldo: el plano que diga `portada` (el primero), a la mitad.
    k = min(max(1, int(d.datos.get("portada_plano", 1))), len(d.tramos)) - 1
    a, b = d.tramos[k]
    f = round(a + (b - a) * .55)
    doc["comic"] = {**d.doc, "portada": {"f": f, "html": comic_letras.portada(portada_titulo, d.W, d.H, d.cara_en(k, f))}}
    guardar_json(archivo, doc, indent=None, salto=False)


def _silencio(archivo: Path, total: float) -> Path:
    with wave.open(str(archivo), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(48000)
        w.writeframes(bytes(round(total * 48000) * 2))
    return archivo


def _musica(proyecto: Path, d: Direccion, total: float) -> Path | None:
    """La del usuario o, sin ella, la banda que se sintetiza aquí (`"musica": false`, ninguna)."""
    suya = next((proyecto / p for p in ("public/musica.mp3", "musica.mp3") if (proyecto / p).exists()), None)
    humor = d.datos.get("musica", "alegre")
    if suya or not humor:
        return suya
    return comic_sonido.banda(proyecto / "public" / "musica.wav", total, humor, d.callada)


def anotar_fuentes(proyecto: Path, leido: dict, d: Direccion) -> None:
    """FUENTES.md: de dónde sale cada hecho y que los dibujos son dibujos. Va con la publicación, no en pantalla."""
    lineas = ["# Fuentes", "", "## Hechos", ""]
    for h in leido["hechos"].values():
        lineas.append(f"- {' '.join(h.datos or h.citas)} — {'; '.join(h.fuentes)}")
    lineas += ["", "## Dibujos", "", "- Las escenas son ilustraciones de cómic hechas para este video, no fotografías ni retratos."]
    if sale := [f"{p.get('nombre') or d.dib.nombre_de(n)} ({p['murio']})" for n, p in d.dib.personajes.items() if not p.get("inventado")]:
        lineas.append(f"- Personas reales dibujadas como personajes, con el año en que murieron: {', '.join(sale)}.")
    if gente := [p.get("nombre") or n.replace("-", " ") for n, p in d.dib.personajes.items() if p.get("inventado")]:
        lineas.append(f"- Figuras sin nombre, inventadas para acompañar: {', '.join(gente)}.")
    (proyecto / "FUENTES.md").write_text("\n".join(lineas) + "\n", encoding="utf-8", newline="\n")


def hacer(proyecto: Path, leido: dict, op: dict, preparar) -> None:
    """`preparar`: lo que deja el proyecto listo para dibujar (las fuentes y node_modules), de hacer.py."""
    datos, formato, muda = leido["datos"], leido["formato"], op.get("muda")
    ancho, alto = FORMATOS[formato]
    reloj = Reloj(proyecto)
    for c in ("out", "revision", "public"):
        (proyecto / c).mkdir(exist_ok=True)
    if (proyecto / "package.json").exists() and '"three"' not in (proyecto / "package.json").read_text(encoding="utf-8"):
        # Un proyecto de antes de este aspecto: sus paquetes no traen con qué dibujar las láminas.
        for x in ("package.json", "package-lock.json"):
            shutil.copy2(SKILL / "plantilla" / x, proyecto / x)
        suyos = proyecto / "node_modules"
        if suyos.is_symlink():
            os.unlink(suyos)
        elif getattr(os.path, "isjunction", lambda _: False)(suyos):
            os.rmdir(suyos)  # en Windows es una unión: se quita ella, no lo que enlaza
    preparar(proyecto)

    guardada = proyecto / "revision" / "transcripcion.json"
    texto = " ".join(p["texto"] for p in leido["partes"])
    if muda:
        reloj.paso("tiempos, sin voz…")
        palabras = (palabras_tiempo(corregir(json.loads(guardada.read_text(encoding="utf-8")), datos.get("corrige"), texto, datos.get("idioma", "es-419")), 0.0)
                    if guardada.exists() else parejas(texto))
        total = datos.get("total") or palabras[-1][1] + RESPIRO
        voz = _silencio(proyecto / "revision" / "silencio.wav", total)
    else:
        reloj.paso("voz…")
        voz = la_voz(proyecto)
        total = duracion(voz) + RESPIRO
        for x in voz_mal(total - RESPIRO, rango(datos, leido["version"]), "la historia"):
            sys.exit(f"✗ Con la voz de verdad: {x}")
        reloj.paso("transcripción…")
        palabras = palabras_tiempo(corregir(segmentos_de(voz, guardada, transcribir, reloj), datos.get("corrige"), texto, datos.get("idioma", "es-419")), 0.0)
    palabras = [p for p in palabras if palabras_de(p[2])]
    indices, malos = anclar(datos["momentos"], [" ".join(palabras_de(w)) for _, _, w in palabras], "la voz")
    if malos:
        sys.exit("✗ momentos.json:\n  " + "\n  ".join(malos))

    reloj.paso("dibujos…")
    dib = Dibujos(proyecto, formato)
    d = Direccion(datos, dib, palabras, [0, *indices[1:]], total, formato)
    if falta := dib.faltan(d.usados):
        sys.exit(f"✗ Faltan {len(falta)} dibujos en fuentes/dibujos/: {', '.join(falta)}. Los pide y los recoge scripts/dibujos.py (COMIC.md).")
    try:
        dib.preparar(d.usados)
    except Vacio as e:
        sys.exit(f"✗ {e}")
    # Otra vez, ya con lo que ocupa cada dibujo recortado: de ahí salen su sitio y su tamaño.
    d = Direccion(datos, dib, palabras, [0, *indices[1:]], total, formato)
    if d.errores:
        sys.exit("✗ La historia, con sus dibujos y sus tiempos:\n  " + "\n  ".join(d.errores))
    d.doc["medidas"] = dib.medidas
    anotar_fuentes(proyecto, leido, d)
    con_ia = None if muda else pedir_portada(proyecto, con_imagenes(proyecto, op.get("imagenes")), titulo_portada(datos["portada_titulo"]), MUNDO,
                                             f"The video tells the true story «{datos['titulo']}». Keep the characters and places of the attached drawings.",
                                             [f for n in dib.orden()[:2] if (f := dib.archivo(n))], horizontal=ancho > alto)

    reloj.paso("sonido…")
    tmp = proyecto / "work" / "sonidos"
    cues = comic_sonido.efectos(d.sonidos, tmp, total, 1 if muda else .5)
    musica = _musica(proyecto, d, total)
    if muda:
        cruda = proyecto / "revision" / "mezcla.wav"
        mezclar(voz, total, cruda, cues, musica, .62 if musica else 0)
        subprocess.run(["node", str(BASE / "masterizar.mjs"), str(cruda), str(proyecto / "public" / "sonido.wav"), "--pico", "-1.4"], check=True)
        pistas = None
    else:
        pistas = sonar(proyecto, voz, cues, total)

    reloj.paso("edición…")
    if not plantilla.al_dia(proyecto, SKILL, "Historia.tsx") and not (proyecto / "src" / "Comic.tsx").exists():
        plantilla.poner(proyecto, SKILL)
    edicion(proyecto, d, datos["titulo"], titulo_portada(datos["portada_titulo"]), total, pistas)
    # Los dibujos que el usuario puso desde el Editor: si falta uno se para aquí, y FUENTES.md los nombra.
    cambiados.al_dia(proyecto)

    reloj.paso("render…")
    nombre = op.get("nombre") or re.sub(r"^historia-", "", proyecto.name)
    mudo, final = (proyecto / "out" / f for f in (f"_historia-{nombre}-video.mp4", f"historia-{nombre}{'-muda' if muda else ''}.mp4"))
    candado.tomar(proyecto)
    try:
        comprobar_disco(proyecto)
        dibujar(proyecto, mudo, "Comic", calidad=("--3d",))
        entrega.con_sonido(proyecto, mudo, final)
    finally:
        candado.soltar(proyecto)

    reloj.paso("portada…")
    png = entrega.portada(proyecto, final, "historia-comic", esperar_portada(proyecto, con_ia, reloj.inicio, "la que se dibuja con sus personajes"),
                          {"propuesto": titulo_portada(datos["portada_titulo"]), "fuente": "public/assets/historia/fonts/LilitaOne-Regular.ttf", "color": "#ffc531"}, alto > ancho and not muda)

    reloj.paso("comprobación…")
    bien = entrega.comprobado(final, ancho, alto)
    lamina = hoja(final, proyecto / "revision" / "hoja.png", cada=max(1, total / 40))
    entrega.limpiar(proyecto, "work/sonidos", "revision/silencio.wav")
    if not bien:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    monetizar.comprobar(proyecto, datos, alto > ancho and not muda, video=None if muda else final)
    reloj.listo(final, [lamina, png])
