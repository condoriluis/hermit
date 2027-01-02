"""
El video de mapas animados, del proyecto a `out/mapas-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal]
                                                  [--nombre <n>] [--imagenes chatgpt|gemini|"<modelo de Flow>"]

`--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit; sin ella, el directorio actual.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada cosa):
- `mapa.json`: los lugares, los territorios, las rutas, los flujos, los frentes y los hechos, cada uno con su fuente.
- `guion.md`: lo que se dice, en sus cuatro partes.
- `momentos.json`: qué se ve en cada palabra y el aspecto del mapa.
- `fuentes/voz/*.wav`, masterizada (VOZ.md); `public/musica.mp3`, opcional.

`--revisa` lo comprueba todo en unos segundos, sin red, ni voz, ni render: hasta que cada nombre quepa en su sitio. Lo demás
sale solo: la transcripción, los tiempos, las fotos, el sonido, el mapa, el render por partes, la portada (dentro del video
en vertical; la miniatura en horizontal), `FUENTES.md`, `capitulos.txt` (en la larga) y la hoja de cuadros.
"""

import hashlib
import re
import shutil
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "components"))
sys.path.insert(0, str(SKILL / "scripts"))
import cambiados  # noqa: E402
import candado  # noqa: E402
import capitulos  # noqa: E402
import declaracion  # noqa: E402
import director  # noqa: E402
import letras  # noqa: E402
import monetizar  # noqa: E402
import montaje  # noqa: E402
import plantilla  # noqa: E402
from bancos import Falla, es_local, traer_items  # noqa: E402
from entrega import color_de, comprobado, con_sonido, limpiar, portada  # noqa: E402
from espacio import comprobar_disco, enlazar_modulos  # noqa: E402
from guion import donde_entra, palabras, parejo  # noqa: E402
from hermit import duracion, transcribir  # noqa: E402
from momentos import (Reloj, con_imagenes, esperar_portada, hoja, opcion, parar, pedir_portada,  # noqa: E402
                      segmentos_de, texto_guion, tiempos_de_escenas, titulo_portada)
from narracion import corregir, efectos, la_voz, sonar  # noqa: E402
from nuevo import piezas  # noqa: E402
from partes import dibujar  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

# Lo que el video sigue tras la última palabra, para ver el mapa final.
RESPIRO = 1.8
FRONTERAS = ("Las fronteras de otro tiempo son de [Cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria), Seshat Global History "
             "Databank, con licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Están simplificadas para dibujarlas, y son aproximadas.")
DIBUJADAS = "Las fronteras dibujadas para el video siguen el mapa de su fuente, y son aproximadas."
HOY = "Las costas, los países de hoy y las zonas en disputa son de [Natural Earth](https://www.naturalearthdata.com), de dominio público."
RELIEVE = "El relieve es el sombreado de [shadedrelief.com](https://www.shadedrelief.com), del paquete basemap-data, con licencia MIT (© 2011 Jeffrey Whitaker)."
# Cómo se ve cada aspecto, para la portada con IA.
MUNDO = {"atlas": "an engraved antique atlas plate on cream paper, pale sage sea with engraved water lines, one territory in oxide red, bold high-contrast serif lettering",
         "noche": "a dark midnight-blue world map made of tiny dots of light, one territory glowing amber, bold clean sans lettering in white",
         "cartel": "a flat cut-paper map with hard shadows, teal sea, cream land, one vermilion country, huge condensed uppercase lettering"}


def comprobar(raiz: Path, formato: str | None, mapa: bool = True) -> dict:
    """Todo lo que se puede saber sin voz: para con cada cosa que falla, agrupada por su archivo. Con `mapa`, también si los
    nombres caben, que pide armar el video entero."""
    leido, malos = montaje.revisar(raiz, formato)
    juntos = [f"{archivo}: {x}" for archivo, xs in malos.items() for x in xs]
    if juntos:
        sys.exit("✗ El video de mapas:\n  " + "\n  ".join(juntos))
    if mapa:
        dichas = palabras(leido["partes"])
        escenas, subs, total = parejo(donde_entra(leido["momentos"], dichas), dichas)
        fallos = director.componer(leido, escenas, subs, total).fallos
        leido["avisos"] += [f.removeprefix("aviso: ") for f in fallos if f.startswith("aviso: ")]
        parar([f for f in fallos if not f.startswith("aviso: ")])
    return leido


def anotar_fuentes(raiz: Path, leido: dict, registro: dict) -> None:
    """FUENTES.md: de dónde sale cada dato, cada frontera y cada imagen, con su licencia. Va también en la publicación."""
    mapa = leido["mapa"]
    limpio = lambda s: str(s).replace("|", "/")
    lineas = ["# Fuentes", "", "## Datos", ""]
    for f in mapa["fuentes"].values():
        lineas.append(f"- {f['nombre']}" + (f", {f['fecha']}" if f["fecha"] else "") + "".join(f": {x}" for x in (f["referencia"], f["url"]) if x))
    formas = [e for mo in leido["momentos"] for c in mo["g"].get("cuales", []) for e in c["etapas"]]
    formas += [x for mo in leido["momentos"] for x in [*(c["forma"] for c in mo["g"]["con"] if "forma" in c), *(mo["g"][k] for k in ("este", "sobre") if k in mo["g"])]]
    lineas += ["", "## El mapa", "", *([f"- {FRONTERAS}"] if any(x["clio"] for x in formas) else []), *([f"- {DIBUJADAS}"] if any(x["aproximada"] and not x["clio"] for x in formas) else []), f"- {HOY}", f"- {RELIEVE}"]
    # Como las leen `cambiados.py` y los demás estilos: lo de los bancos por su número, lo del proyecto por su ruta.
    if registro:
        lineas += ["", "## Imágenes", "", "| Material | Fuente | Licencia | Revisar derechos |", "|---|---|---|---|"]
        lineas += [f"| `{k}` ({v['tipo']}) | {limpio(v.get('pagina') or v['ref'])} | {limpio(v.get('licencia') or 'sin anotar')} | {limpio(v.get('revisar') or '—')} |" for k, v in registro.items()]
    propias = dict.fromkeys(r for mo in leido["momentos"] if (r := str(mo.get("foto") or "").replace("\\", "/")) in mapa["imagenes"])
    if propias:
        lineas += ["", "| Imagen del proyecto | De quién es |", "|---|---|", *(f"| `{r}` | {limpio(mapa['imagenes'][r])} |" for r in propias)]
    (raiz / "FUENTES.md").write_text("\n".join(lineas) + "\n", encoding="utf-8", newline="\n")


def servir(raiz: Path, archivo: Path) -> str:
    """Una foto en `public/material/`, que es lo único que Remotion sirve; su original sigue en `fuentes/`."""
    casa = raiz / "public" / "material"
    casa.mkdir(parents=True, exist_ok=True)
    copia = casa / f"{hashlib.sha1(archivo.read_bytes()).hexdigest()[:12]}{archivo.suffix.lower()}"
    if not copia.exists():
        shutil.copyfile(archivo, copia)
    return f"material/{copia.name}"


def las_fotos(raiz: Path, momentos: list[dict]) -> tuple[dict[int, str], dict, dict]:
    """Las fotos de los momentos, ya en `public/material/`: `{momento: src}`, lo que se bajó con su licencia y los huecos que
    el Editor deja cambiar."""
    registro: dict = {}
    casa = raiz / "fuentes" / "material"
    casa.mkdir(parents=True, exist_ok=True)
    escenas = [{"palabra": mo["palabra"], "vez": mo.get("vez"), "material": [{"foto": mo["foto"]}] if mo.get("foto") else []} for mo in momentos]
    try:
        archivos = [traer_items(raiz, e["material"], k, casa, registro) for k, e in enumerate(escenas)]
    except Falla as f:
        sys.exit(f"✗ {f}")
    if not registro:
        casa.rmdir()
    suyos, huecos = declaracion.con_huecos(raiz, escenas, lambda e: f"{e['palabra']}|{e['vez'] or ''}", es_local, archivos)
    fotos = {}
    for k, grupo in enumerate(archivos):
        for archivo in grupo:
            fotos[k] = servir(raiz, Path(archivo))
            momentos[k]["_hueco"] = suyos[k][0].get("hueco")
    # Las copias de una corrida anterior que ya no salen; lo que puso el usuario ahí no lleva ese nombre.
    for f in (raiz / "public" / "material").glob("*"):
        if re.fullmatch(r"[0-9a-f]{12}\.\w+", f.name) and f"material/{f.name}" not in fotos.values():
            f.unlink()
    return fotos, registro, huecos


def letrero(edicion: dict) -> dict:
    """Lo que el Editor necesita para cambiarle el título a la portada, de la edición que ella dibuja."""
    return {"propuesto": edicion["titulo"], "fuente": f"public/assets/mapas/fonts/{letras.ARCHIVO[letras.ASPECTOS[edicion['aspecto']]['titulo']]}",
            "color": color_de(edicion["css"], "ma-marco", f"aspecto={edicion['aspecto']}")}


def main() -> None:
    args = sys.argv[1:]
    en, formato, nombre, imagenes = (opcion(args, o) for o in ("--en", "--formato", "--nombre", "--imagenes"))
    if [a for a in args if a != "--revisa"]:
        sys.exit(__doc__)
    if formato is not None and formato not in montaje.FORMATOS:
        sys.exit('✗ --formato es "vertical" u "horizontal".')
    raiz = Path(en).resolve() if en else Path.cwd()
    # La carpeta de las skills no es un proyecto: el video no lo vería nadie.
    if raiz == SKILL.parent or SKILL.parent in raiz.parents:
        sys.exit(f"✗ {raiz} es la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")
    revisa = "--revisa" in args
    leido = comprobar(raiz, formato, revisa)
    monetizar.comprobar(raiz, leido["doc"], leido["formato"] == "vertical", palabras=len(palabras(leido["partes"])), respiro=RESPIRO)
    if revisa:
        for aviso in leido["avisos"]:
            print(f"· Aviso: {aviso}")
        print("✓ mapa.json, guion.md y momentos.json bien: ya puedes generar la voz y lanzar hacer.py de fondo")
        return
    candado.tomar(raiz)
    try:
        hacer(raiz, leido, nombre or re.sub(r"^mapas-", "", raiz.name), con_imagenes(raiz, imagenes))
    finally:
        candado.soltar(raiz)


def hacer(raiz: Path, leido: dict, nombre: str, con: str) -> None:
    doc, momentos, version = leido["doc"], leido["momentos"], leido["version"]
    ancho, alto = montaje.FORMATOS[leido["formato"]]
    reloj = Reloj(raiz)
    for d in ("out", "revision", "public"):
        (raiz / d).mkdir(exist_ok=True)
    piezas(raiz)
    plantilla.al_dia(raiz, SKILL, "Mapas.tsx")
    if not (raiz / "node_modules" / "remotion").is_dir():
        enlazar_modulos(raiz, "mapas-animados", SKILL / "plantilla")
    reloj.paso("voz…")
    voz = la_voz(raiz)
    ia = pedir_portada(raiz, con, titulo_portada(doc["portada_titulo"]), f"Style: {MUNDO[leido['aspecto']]}",
                       f"The video is told on one map and answers: {momentos[0].get('titulo') or doc['portada_titulo']}. No flags and no real person's face.",
                       horizontal=ancho > alto, idioma=leido["idioma"])
    total = duracion(voz) + RESPIRO
    # La voz ya está hecha: si no dura lo suyo, se dice y no para.
    for x in capitulos.voz_mal(total, leido["dura"]):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, raiz / "revision" / "transcripcion.json", transcribir, reloj), doc.get("corrige"), texto_guion(raiz), leido["idioma"])
    escenas = tiempos_de_escenas([{k: mo[k] for k in ("palabra", "vez") if k in mo} for mo in momentos], segmentos, total, de="momentos.json")
    if malos := montaje.de_ritmo(momentos, [e["t1"] - e["t0"] for e in escenas], version):
        # La voz ya está hecha: se dice, y solo para lo que no se alcanzaría a ver.
        graves = [m for m in malos if "no da tiempo" in m or "no se siguen" in m]
        print("".join(f"  aviso: {m}\n" for m in malos if m not in graves), end="", flush=True)
        if graves:
            sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(graves))

    reloj.paso("fotos…")
    fotos, registro, huecos = las_fotos(raiz, momentos)
    anotar_fuentes(raiz, leido, registro)

    reloj.paso("mapa…")
    hecho = director.componer(leido, escenas, palabras_tiempo(segmentos, 0.0), total, fotos)
    parar([f for f in hecho.fallos if not f.startswith("aviso: ")])

    reloj.paso("sonido…")
    edicion = hecho.edicion
    edicion["sonido"] = sonar(raiz, voz, efectos(hecho.golpes, total), total)
    edicion["audio"] = f"sonido.wav?v={int((raiz / 'public' / 'sonido.wav').stat().st_mtime)}"
    if huecos:
        edicion["huecos"] = huecos
    # Primero la geometría: el motor en vivo relee en cuanto cambia la edición.
    declaracion.escribir(raiz / "src" / "geometria.json", hecho.geometria)
    declaracion.escribir(raiz / "src" / "edicion.json", edicion)
    # Las fotos que el usuario puso desde el Editor: si falta una se para aquí, y FUENTES.md las nombra.
    cambiados.al_dia(raiz)
    for x in capitulos.escribir(raiz, [(e["t0"], mo["capitulo"]) for mo, e in zip(momentos, escenas) if mo["tipo"] == "capitulo"], edicion["titulo"], total):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("render…")
    comprobar_disco(raiz)
    mudo, final = raiz / "out" / f"_mapas-{nombre}-video.mp4", raiz / "out" / f"mapas-{nombre}.mp4"
    dibujar(raiz, mudo, "Mapas")
    con_sonido(raiz, mudo, final)

    reloj.paso("portada…")
    png = portada(raiz, final, "mapas-animados", esperar_portada(raiz, ia, reloj.inicio, "la que se dibuja con su mapa"), letrero(edicion), alto > ancho)

    reloj.paso("comprobación…")
    bien = comprobado(final, ancho, alto)
    laminas = [hoja(final, raiz / "revision" / "hoja.png", cada=max(1.5, total / 120)), png]
    limpiar(raiz)
    if not bien:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    monetizar.comprobar(raiz, doc, alto > ancho, video=final)
    if any(v.get("revisar") for v in registro.values()):
        print("  Derechos por revisar (FUENTES.md): díselo al usuario.", flush=True)
    if version == "larga":
        print(f"  Los capítulos, para la descripción de YouTube, en {raiz / 'capitulos.txt'}.", flush=True)
    print("  El crédito de las fronteras (FUENTES.md) va también en el texto de la publicación.", flush=True)
    reloj.listo(final, laminas)


if __name__ == "__main__":
    main()
