"""
El video de «Por dentro», del proyecto a `out/dentro-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal]
                                                  [--nombre <n>] [--imagenes chatgpt|gemini|"<modelo de Flow>"]

`--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit; sin ella, el directorio actual.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada cosa):
- `objeto.json`: el objeto, pieza por pieza, y cómo se mueve (OBJETO.md).
- `hechos.json`: lo que se afirma, cada cosa con su fuente, y lo que se simplificó.
- `guion.md`: lo que se dice, en sus cuatro partes.
- `momentos.json`: qué se ve en cada palabra, el aspecto y el escenario.
- `fuentes/voz/*.wav`, masterizada (VOZ.md); `public/musica.mp3`, opcional.

`--revisa` lo comprueba todo sin red, ni voz, ni render: que las piezas sean sólidos cerrados, que lo que se nombra se vea y
que cada rótulo tenga sitio. La primera vez hace las mallas (un minuto en un objeto con órganos); después solo las que cambian.
Lo demás sale solo: la transcripción, los tiempos, el sonido, el render por partes, la portada (dentro del video en vertical;
la miniatura en horizontal), `FUENTES.md`, `capitulos.txt` (en la larga) y la hoja de cuadros.
"""

import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "components"))
sys.path.insert(0, str(SKILL / "scripts"))
import candado  # noqa: E402
import capitulos  # noqa: E402
import datos  # noqa: E402
import declaracion  # noqa: E402
import director  # noqa: E402
import entrega  # noqa: E402
import letras  # noqa: E402
import mallas  # noqa: E402
import monetizar  # noqa: E402
import montaje  # noqa: E402
from entrega import color_de, comprobado, con_sonido, portada  # noqa: E402
from espacio import comprobar_disco, enlazar_modulos  # noqa: E402
from guion import donde_entra, palabras, parejo  # noqa: E402
from hermit import duracion, transcribir  # noqa: E402
from momentos import (Reloj, con_imagenes, esperar_portada, hoja, opcion, parar, pedir_portada,  # noqa: E402
                      segmentos_de, tiempos_de_escenas, titulo_portada)
from narracion import corregir, efectos, la_voz, sonar  # noqa: E402
from nuevo import piezas  # noqa: E402
from partes import dibujar  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

SFX = SKILL / "sfx"
# Lo que el video sigue tras la última palabra, para ver el objeto acabar su gesto.
RESPIRO = 1.8
# Cómo se ve cada aspecto, para la portada con IA.
MUNDO = {"estudio": "a studio product photograph of the object cut open, soft key light, real materials, one plain backdrop, bold clean sans lettering",
         "lamina": "an ink and watercolour technical plate on cream paper, cross-hatched shadows, bold high-contrast serif lettering",
         "cristal": "the object at night with a clear glass shell and its glowing inner parts, black background, bold clean sans lettering in white"}


def comprobar(raiz: Path, formato: str | None, entero: bool = True) -> dict:
    """Todo lo que se puede saber sin voz: para con cada cosa que falla, agrupada por su archivo. `entero`: también si lo que
    se nombra se ve y si los rótulos caben, que pide las mallas."""
    leido, malos = montaje.revisar(raiz, formato)
    juntos = [f"{archivo}: {x}" for archivo, xs in malos.items() for x in xs]
    if juntos:
        sys.exit("✗ El video de «Por dentro»:\n  " + "\n  ".join(juntos))
    if entero:
        cajas, dichas = preparar(raiz, leido), palabras(leido["partes"])
        parar(director.componer(leido, cajas, *parejo(donde_entra(leido["planos"], dichas), dichas), raiz / "public").fallos)
    return leido


def preparar(raiz: Path, leido: dict) -> dict:
    """Los módulos de la plantilla, las fuentes y las mallas del objeto."""
    piezas(raiz)
    if not (raiz / "node_modules" / "remotion").is_dir():
        enlazar_modulos(raiz, "por-dentro", SKILL / "plantilla")
    return mallas.mallar(raiz, leido)


def anotar_fuentes(raiz: Path, leido: dict) -> None:
    """FUENTES.md: de dónde sale cada dato y qué se simplificó. Va también en la publicación."""
    h = leido["hechos"]
    lineas = ["# Fuentes", "", "## Datos", ""]
    for x in h["hechos"].values():
        lineas.append(f"- {x['dato']} — " + "; ".join(f"[{h['fuentes'][q]['nombre']}]({h['fuentes'][q]['url']})" for q in x["fuente"]))
    for c in dict.fromkeys(mo["escala"] for mo in leido["momentos"] if mo["tipo"] == "escala"):
        lineas.append(f"- {datos.COSAS[c]['es-419']}: {datos.COSAS[c]['mm']} mm — [{datos.COSAS[c]['fuente']}]({datos.COSAS[c]['url']})")
    lineas += ["", "## Lo que está simplificado", "", *(f"- {s['que']}" for s in h["simplificado"])]
    lineas += ["", "## El modelo", "", "- El objeto es un modelo 3D hecho para este video, sin material de otros. Sus sólidos se calculan con [Manifold](https://github.com/elalish/manifold) "
               "(Apache-2.0) y se dibujan con [three.js](https://threejs.org) (MIT)."]
    (raiz / "FUENTES.md").write_text("\n".join(lineas) + "\n", encoding="utf-8", newline="\n")


def limpiar(raiz: Path) -> None:
    entrega.limpiar(raiz, "work/mallas", "work/objeto.json")


def letrero(edicion: dict) -> dict:
    """Lo que el Editor necesita para cambiarle el título a la portada, de la edición que ella dibuja."""
    # Un escenario claro pone las letras en tinta: lo dice `escenarios.ts`, que es de donde lo lee la portada.
    claro = re.search(rf"^  {edicion['escenario']}: .*claro: true", (SKILL / "plantilla" / "src" / "escenarios.ts").read_text(encoding="utf-8"), re.M)
    return {"propuesto": edicion["titulo"], "fuente": f"public/assets/dentro/fonts/{letras.ARCHIVO[letras.ASPECTOS[edicion['aspecto']]['titulo']]}",
            "color": color_de(edicion["css"], "pd-marco", f"aspecto={edicion['aspecto']}", *(["claro"] if claro else []))}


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
        print("✓ objeto.json, hechos.json, guion.md y momentos.json bien: ya puedes generar la voz y lanzar hacer.py de fondo")
        return
    candado.tomar(raiz)
    try:
        hacer(raiz, leido, nombre or re.sub(r"^dentro-", "", raiz.name), con_imagenes(raiz, imagenes))
    finally:
        candado.soltar(raiz)


def hacer(raiz: Path, leido: dict, nombre: str, con: str) -> None:
    doc, version = leido["doc"], leido["version"]
    ancho, alto = montaje.FORMATOS[leido["formato"]]
    reloj = Reloj(raiz)
    for d in ("out", "revision", "public"):
        (raiz / d).mkdir(exist_ok=True)
    reloj.paso("voz…")
    voz = la_voz(raiz)
    ia = pedir_portada(raiz, con, titulo_portada(doc["portada_titulo"]), f"Style: {MUNDO[leido['aspecto']]}",
                       f"The video opens this object and shows how it works inside: {leido['objeto']['nombre']}. No brand names and no person's face.", horizontal=ancho > alto, idioma=leido["idioma"])
    total = duracion(voz) + RESPIRO
    # La voz ya está hecha: si no dura lo suyo, se dice y no para.
    for x in capitulos.voz_mal(total, leido["dura"]):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, raiz / "revision" / "transcripcion.json", transcribir, reloj), doc.get("corrige"))
    escenas = tiempos_de_escenas([{k: p[k] for k in ("palabra", "vez") if k in p} for p in leido["planos"]], segmentos, total, de="momentos.json")
    malos = montaje.ritmo(leido["momentos"], leido["planos"], [e["t1"] - e["t0"] for e in escenas])
    # La voz ya está hecha: se dice, y solo para lo que no se alcanzaría a ver.
    graves = [m for m in malos if "no da tiempo" in m]
    print("".join(f"  aviso: {m}\n" for m in malos if m not in graves), end="", flush=True)
    if graves:
        sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(graves))

    reloj.paso("objeto…")
    cajas = preparar(raiz, leido)
    anotar_fuentes(raiz, leido)
    hecho = director.componer(leido, cajas, escenas, palabras_tiempo(segmentos, 0.0), total, raiz / "public")
    parar(hecho.fallos)

    reloj.paso("sonido…")
    edicion = hecho.edicion
    edicion["sonido"] = sonar(raiz, voz, efectos(hecho.golpes, total, SFX), total)
    edicion["audio"] = f"sonido.wav?v={int((raiz / 'public' / 'sonido.wav').stat().st_mtime)}"
    declaracion.escribir(raiz / "src" / "edicion.json", edicion)
    entra = {p["momento"]: e["t0"] for p, e in zip(leido["planos"], escenas) if p["paso"] == 0}
    for x in capitulos.escribir(raiz, [(entra[k], mo["capitulo"]) for k, mo in enumerate(leido["momentos"]) if mo["tipo"] == "capitulo"], edicion["titulo"], total):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("render…")
    comprobar_disco(raiz)
    mudo, final = raiz / "out" / f"_dentro-{nombre}-video.mp4", raiz / "out" / f"dentro-{nombre}.mp4"
    dibujar(raiz, mudo, "Dentro")
    con_sonido(raiz, mudo, final)

    reloj.paso("portada…")
    png = portada(raiz, final, "por-dentro", esperar_portada(raiz, ia, reloj.inicio, "la que se dibuja con su objeto"), letrero(edicion), alto > ancho)

    reloj.paso("comprobación…")
    bien = comprobado(final, ancho, alto)
    laminas = [hoja(final, raiz / "revision" / "hoja.png", cada=max(1.5, total / 120)), png]
    limpiar(raiz)
    if not bien:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    monetizar.comprobar(raiz, doc, alto > ancho, video=final)
    if version == "larga":
        print(f"  Los capítulos, para la descripción de YouTube, en {raiz / 'capitulos.txt'}.", flush=True)
    print("  Las fuentes (FUENTES.md) van también en el texto de la publicación.", flush=True)
    reloj.listo(final, laminas)


if __name__ == "__main__":
    main()
