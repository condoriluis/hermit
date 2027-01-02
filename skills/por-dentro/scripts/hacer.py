"""
El video de «Por dentro», del proyecto a `out/dentro-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal]
                                                  [--nombre <n>] [--imagenes chatgpt|gemini|"<modelo de Flow>"]

`--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit; sin ella, el directorio actual.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada cosa):
- `objeto.json`: el objeto, pieza por pieza, y cómo se mueve (OBJETO.md). Con el aspecto `gigante` no va (GIGANTE.md).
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
import shutil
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
import gigante  # noqa: E402
import letras  # noqa: E402
import mallas  # noqa: E402
import monetizar  # noqa: E402
import montaje  # noqa: E402
from entrega import color_de, comprobado, con_sonido, portada  # noqa: E402
from espacio import comprobar_disco, enlazar_modulos  # noqa: E402
from guion import donde_entra, palabras, parejo  # noqa: E402
from hermit import duracion, transcribir  # noqa: E402
from momentos import (Reloj, con_imagenes, esperar_portada, hoja, opcion, parar, pedir_portada,  # noqa: E402
                      segmentos_de, texto_guion, tiempos_de_escenas, titulo_portada)
from narracion import corregir, efectos, la_voz, sonar  # noqa: E402
from nuevo import piezas  # noqa: E402
from partes import dibujar  # noqa: E402
from plantilla import mundo  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

SFX = SKILL / "sfx"
# Lo que el video sigue tras la última palabra, para ver el objeto acabar su gesto.
RESPIRO = gigante.RESPIRO
# Cómo se ve cada aspecto, para la portada con IA.
MUNDO = {"estudio": "a studio product photograph of the object cut open, soft key light, real materials, one plain backdrop, bold clean sans lettering",
         "lamina": "an ink and watercolour technical plate on cream paper, cross-hatched shadows, bold high-contrast serif lettering",
         "cristal": "the object at night with a clear glass shell and its glowing inner parts, black background, bold clean sans lettering in white",
         "gigante": "a colourful stylised 3D animation still: an enormous structure at human height with small round-faced cartoon people reacting to it, warm golden light, a city behind, the title on heavy steel plates hanging from two cables"}


def comprobar(raiz: Path, formato: str | None, entero: bool = True) -> dict:
    """Todo lo que se puede saber sin voz: para con cada cosa que falla, agrupada por su archivo. `entero`: también si lo que
    se nombra se ve y si los rótulos caben, que pide las mallas."""
    leido, malos = (gigante if montaje.es_gigante(raiz) else montaje).revisar(raiz, formato)
    juntos = [f"{archivo}: {x}" for archivo, xs in malos.items() for x in xs]
    if juntos:
        sys.exit("✗ El video de «Por dentro»:\n  " + "\n  ".join(juntos))
    if entero and leido["aspecto"] != gigante.ASPECTO:
        cajas, dichas = preparar(raiz, leido), palabras(leido["partes"])
        parar(director.componer(leido, cajas, *parejo(donde_entra(leido["planos"], dichas), dichas), raiz / "public").fallos)
    return leido


def preparar(raiz: Path, leido: dict) -> dict:
    """Los módulos de la plantilla, las fuentes y las mallas del objeto (un gigante no lleva: su mundo ya está hecho)."""
    piezas(raiz)
    if not (raiz / "node_modules" / "remotion").is_dir():
        enlazar_modulos(raiz, "por-dentro", SKILL / "plantilla")
    if leido["aspecto"] == gigante.ASPECTO:
        al_dia(raiz)
        return {}
    return mallas.mallar(raiz, leido)


def al_dia(raiz: Path) -> None:
    """Un proyecto de antes de los gigantes recibe lo que le falta: las composiciones, el mundo y el motor que comparten."""
    suyo, casa = SKILL / "plantilla" / "src", raiz / "src"
    if (casa / "gigante").is_dir():
        mundo(raiz)
        return
    for f in ("Dentro.tsx", "Portada.tsx"):
        shutil.copy2(suyo / f, casa / f)
    shutil.copytree(suyo / "gigante", casa / "gigante")
    mundo(raiz)


def calidad(leido: dict) -> tuple[str, ...]:
    """Las opciones de `render.cjs` de un gigante: su mundo en 3D va repartido entre varios navegadores. Todo se mueve en todo el
    cuadro: con lo que traen los demás, un minuto pasa de 130 MB. Así no llega a 60 y se ve igual."""
    return ("--navegadores=auto", "--crf=24", "--x264-preset=medium") if leido["aspecto"] == gigante.ASPECTO else ()


def anotar_fuentes(raiz: Path, leido: dict) -> None:
    """FUENTES.md: de dónde sale cada dato y qué se simplificó. Va también en la publicación."""
    h = leido["hechos"]
    lineas = ["# Fuentes", "", "## Datos", ""]
    for x in h["hechos"].values():
        lineas.append(f"- {x['dato']} — " + "; ".join(f"[{h['fuentes'][q]['nombre']}]({h['fuentes'][q]['url']})" for q in x["fuente"]))
    if leido["aspecto"] == gigante.ASPECTO:
        lineas += ["", "## Lo que es del dibujo", "", *(f"- {x}" for x in [*gigante.exagerado(leido), *(s["que"] for s in h["simplificado"])]),
                   "- Se dibuja con [three.js](https://threejs.org) (MIT), sin material de otros."]
        (raiz / "FUENTES.md").write_text("\n".join(lineas) + "\n", encoding="utf-8", newline="\n")
        return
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
    if edicion["aspecto"] == gigante.ASPECTO:
        return {"propuesto": edicion["titulo"], "fuente": f"public/assets/dentro/fonts/{letras.NEGRA}", "color": color_de(edicion["css"], "pd-marco", f"aspecto={gigante.ASPECTO}")}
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
        print(f"✓ {'' if leido['aspecto'] == gigante.ASPECTO else 'objeto.json, '}hechos.json, guion.md y momentos.json bien: ya puedes generar la voz y lanzar hacer.py de fondo")
        return
    candado.tomar(raiz)
    try:
        hacer(raiz, leido, nombre or re.sub(r"^dentro-", "", raiz.name), con_imagenes(raiz, imagenes))
    finally:
        candado.soltar(raiz)


def hacer(raiz: Path, leido: dict, nombre: str, con: str) -> None:
    doc, version = leido["doc"], leido["version"]
    ancho, alto = montaje.FORMATOS[leido["formato"]]
    reloj, grande = Reloj(raiz), leido["aspecto"] == gigante.ASPECTO
    for d in ("out", "revision", "public"):
        (raiz / d).mkdir(exist_ok=True)
    reloj.paso("voz…")
    voz = la_voz(raiz)
    ia = pedir_portada(raiz, con, titulo_portada(doc["portada_titulo"]), f"Style: {MUNDO[leido['aspecto']]}",
                       f"{'The video explains, up close, how this giant holds' if grande else 'The video opens this object and shows how it works inside'}: {leido['objeto']['nombre']}. No brand names and no person's face.", horizontal=ancho > alto, idioma=leido["idioma"])
    total = duracion(voz) + RESPIRO
    # La voz ya está hecha: si no dura lo suyo, se dice y no para.
    for x in capitulos.voz_mal(total, leido["dura"]):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, raiz / "revision" / "transcripcion.json", transcribir, reloj), doc.get("corrige"), texto_guion(raiz), leido["idioma"])
    escenas = tiempos_de_escenas([{k: p[k] for k in ("palabra", "vez") if k in p} for p in leido["planos"]], segmentos, total, de="momentos.json")
    malos = [] if grande else montaje.ritmo(leido["momentos"], leido["planos"], [e["t1"] - e["t0"] for e in escenas])
    # La voz ya está hecha: se dice, y solo para lo que no se alcanzaría a ver.
    graves = [m for m in malos if "no da tiempo" in m]
    print("".join(f"  aviso: {m}\n" for m in malos if m not in graves), end="", flush=True)
    if graves:
        sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(graves))

    reloj.paso("gigante…" if grande else "objeto…")
    cajas = preparar(raiz, leido)
    anotar_fuentes(raiz, leido)
    subs = palabras_tiempo(segmentos, 0.0)
    if grande:
        hecho = gigante.componer(leido, escenas, subs, total)
        # La voz ya está hecha, y la revisión pasó con una pareja: lo que cambió con esta se dice.
        print("".join(f"  aviso: {x}\n" for x in hecho.fallos), end="", flush=True)
    else:
        hecho = director.componer(leido, cajas, escenas, subs, total, raiz / "public")
        parar(hecho.fallos)

    reloj.paso("sonido…")
    edicion = hecho.edicion
    cues = efectos(hecho.golpes, total, SFX)
    if grande:
        cues.insert(0, (0.0, gigante.ambiente(leido, edicion, raiz / "revision" / "ambiente.wav"), 1.0))
    edicion["sonido"] = sonar(raiz, voz, cues, total)
    edicion["audio"] = f"sonido.wav?v={int((raiz / 'public' / 'sonido.wav').stat().st_mtime)}"
    declaracion.escribir(raiz / "src" / "edicion.json", edicion)
    entra = {p["momento"]: e["t0"] for p, e in zip(leido["planos"], escenas) if p["paso"] == 0}
    for x in capitulos.escribir(raiz, [(entra[k], mo["capitulo"]) for k, mo in enumerate(leido["momentos"]) if mo["tipo"] == "capitulo"], edicion["titulo"], total):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("render…")
    comprobar_disco(raiz)
    mudo, final = raiz / "out" / f"_dentro-{nombre}-video.mp4", raiz / "out" / f"dentro-{nombre}.mp4"
    dibujar(raiz, mudo, "Dentro", calidad=calidad(leido))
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
