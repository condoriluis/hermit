"""poner.py — los dos proyectos de prueba de «Clips», con gente dibujada y hechos inventados: nada de lo que dicen es real.

    python server/pruebas-clips/poner.py <carpeta> [entrevista|panaderia] [--formato vertical|horizontal]    dibuja el proyecto
    python server/pruebas-clips/poner.py <carpeta>/<proyecto> --hacer [opciones de hacer.py]                  lo renderiza
    python server/pruebas-clips/poner.py <carpeta> --cuadros       seis cuadros por formato, en <carpeta>/cuadros/hoja.png

Con el video ya dibujado, el primero solo cambia `cortes.json`. `--cuadros` saca los suyos de dos clips cortos ya hechos: el
export del Editor no da cuadros sueltos.

`--hacer` corre el `hacer.py` de verdad. Lo único dado es lo que oiría el transcriptor, que ya se sabe (`oido.json`): así
no hace falta instalar Whisper. Pide NumPy y Pillow; no baja nada.
"""
import json
import re
import runpy
import shutil
import subprocess
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
SKILLS = AQUI.parent.parent / "skills"


def _proyectos() -> dict:
    from dibujo import Persona

    irene = Persona(560, 400, 250, "#d9a07a", "#2e1d18", "largo", "#2f6f73", 205, 1.12, mira=0.8)
    bruno = Persona(1370, 390, 262, "#b97f58", "#4a4340", "corto", "#8d3b52", 112, 0.95, gafas=True, barba=True, mira=-0.8)
    tomas = Persona(860, 400, 290, "#e2b08c", "#6b3a22", "mono", "#46618c", 190, 1.08, delantal="#f1e7d3")
    I, B = {"x": 0.292, "y": 0.37}, {"x": 0.714, "y": 0.36}
    return {
        "entrevista": {
            "sitio": "biblioteca", "gente": [irene, bruno],
            "guion": [
                (0, "¿De quién fue la idea de llenar un barco de libros?", 0.45),
                (1, "De nadie importante. Había un barco parado y una escuela sin libros.", 0.4),
                (1, "Los pescadores lo pintaron en dos domingos.", 0.45),
                (1, "El primer día subieron cuatro niños. El segundo, cuarenta.", 0.9),
                (0, "¿Y si alguien no devuelve un libro?", 0.4),
                (1, "No pasa nada. Aquí no hay multas.", 0.35),
                (1, "Un señor tardó once años en traer una novela.", 0.4),
                (1, "La trajo con una nota: la leyó su hija, y después su nieta.", 0.45),
                (0, "¿Y qué hicieron con la nota?", 0.35),
                (1, "Está dentro del libro. Ahora es la primera página.", 0.9),
                (0, "Cuéntame lo de la tormenta.", 0.4),
                (1, "Fue en marzo. El agua entró de noche, por la cocina.", 0.4),
                (1, "Perdimos trescientos libros en una hora.", 0.45),
                (0, "¿Pensaste en cerrar?", 0.4),
                (1, "Esa noche, sí. Me senté en el muelle con los zapatos llenos de agua.", 0.4),
                (1, "A las seis llegó una niña con una bolsa. Traía dos cuentos suyos.", 0.4),
                (1, "Me dijo: son prestados, me los tienes que devolver.", 0.5),
                (0, "¿Y el resto del pueblo?", 0.35),
                (1, "Antes del mediodía había una fila hasta la plaza.", 0.4),
                (1, "Trajeron recetas, manuales de motores, cartas de amor. Lo que tenían.", 0.45),
                (1, "Contamos novecientos doce. El triple de lo que perdimos.", 0.45),
                (0, "¿Los guardan aparte?", 0.35),
                (1, "No. Llevan una raya azul en el lomo, a la altura del agua.", 0.4),
                (1, "Cada vez que alguien saca uno, se acuerda de esa noche.", 0.5),
                (0, "¿Y los dos cuentos de la niña?", 0.4),
                (1, "Se los devolví. Hoy maneja ella el timón.", 0.9),
            ],
            # De la frase tal a la frase cual, y lo demás del corte.
            "cortes": [
                (0, 3, {"nombre": "el-barco", "gancho": "Cuatro niños el lunes. Cuarenta el martes", "gancho_resaltar": "Cuarenta",
                        "titulo": "El barco parado", "portada_titulo": "Un barco lleno de libros", "tomas": [I, B, B, B],
                        "contexto": {"titulo": "Puerto Lirio", "lineas": ["Pueblo inventado de 900 vecinos", "Su escuela no tenía biblioteca"], "frase": 1},
                        "cierre": {"texto": "Nadie esperó a tener un edificio. Usaron lo que ya estaba ahí. ¿Qué hay parado en tu barrio?",
                                   "frase": "Usaron lo que ya estaba ahí", "pregunta": "¿Qué hay parado en tu barrio?"}}),
                (4, 9, {"nombre": "la-nota", "gancho": "Devolvió el libro once años después", "gancho_resaltar": "once años", "titulo": "Sin multas",
                        "portada_titulo": "Once años tarde", "tomas": [I, B, B, {**B, "zoom": 1.25}, I, B],
                        "intro": {"texto": "En esta biblioteca nadie paga multas. Y por eso pasó algo que no esperaban: un libro volvió con una historia adentro.",
                                  "planos": [{"frase": 7, "x": 0.714, "y": 0.36, "zoom": 1.3}, {"frase": 4, "palabra": "Y por eso", "x": 0.292, "y": 0.37},
                                             {"frase": 9, "palabra": "un libro volvió", "x": 0.714, "y": 0.36}]}}),
                (10, 25, {"nombre": "la-tormenta", "gancho": "Perdieron 300 libros en una hora", "gancho_resaltar": "300 libros", "titulo": "La noche del agua",
                          "portada_titulo": "300 libros bajo el agua",
                          "tomas": [I, B, {**B, "zoom": 1.25}, I, B, {**B, "zoom": 1.2}, B, I, B, {**B, "zoom": 1.2}, B, I, B, {**B, "zoom": 1.2}, I, B],
                          "contexto": {"titulo": "Lo que se mojó", "lineas": ["300 libros perdidos", "912 llegaron de las casas"], "frase": 12},
                          "cierre": {"texto": "Pudieron esconder la marca del agua. Prefirieron que se viera. ¿Tú qué guardarías con su cicatriz?",
                                     "frase": "Prefirieron que la marca se viera", "pregunta": "¿Tú qué guardarías con su cicatriz?"}}),
            ],
            "datos": {"de_quien": {"es": "ajeno", "quien": "Canal inventado Mar Adentro"}, "gancho_forma": "titular", "firma": "Lucía (voz de prueba)",
                      "monetizar": True,
                      "compilacion": {"titulo": "El barco que presta libros", "resaltar": "presta libros", "orden": [3, 1, 2],
                                      "razon": "Abre la tormenta, que es lo que más está en juego; el origen responde a cómo empezó, y la nota cierra en calma",
                                      "cierre": {"texto": "Un barco viejo, sin multas y con una raya azul. A veces basta con prestar. ¿Qué prestarías tú?",
                                                 "frase": "A veces basta con prestar", "pregunta": "¿Qué prestarías tú?"}}},
            "voz": (165, 1.05), "musica": True,
        },
        "panaderia": {
            "sitio": "horno", "gente": [tomas],
            "guion": [
                (0, "Todo el mundo le echa la culpa a la harina.", 0.4),
                (0, "Yo tiré ochenta panes antes de mirar el termómetro.", 0.45),
                (0, "Mi masa estaba a diecinueve grados. Dormida.", 0.4),
                (0, "La subí a veinticuatro y no cambié nada más.", 0.4),
                (0, "Al día siguiente abrí el horno y me puse a llorar.", 0.9),
                (0, "La gente quiere pan en dos horas.", 0.4),
                (0, "El mío tarda veintidós, y solo trabajo quince minutos.", 0.45),
                (0, "Lo demás lo hace el frío, mientras yo duermo.", 0.4),
                (0, "Si la cortas y ves burbujas de lado a lado, ya está.", 0.45),
                (0, "Si no, espera. El pan no lleva prisa, la prisa la llevas tú.", 0.9),
            ],
            "cortes": [
                (0, 4, {"nombre": "ochenta-panes", "gancho": "Tiré 80 panes por 5 grados", "gancho_resaltar": "80 panes", "portada_titulo": "80 panes a la basura",
                        "tomas": [{"x": 0.448, "y": 0.37}, {"x": 0.448, "y": 0.37, "zoom": 1.3}, {"x": 0.448, "y": 0.37}, {"x": 0.448, "y": 0.37, "zoom": 1.1}, {"x": 0.448, "y": 0.37}],
                        "contexto": {"titulo": "19 °C contra 24 °C", "lineas": ["Dato inventado para esta prueba", "Misma harina, misma agua"], "frase": 2},
                        "cierre": {"frase": "No era la harina: era el frío", "pregunta": "¿A cuánto está tu cocina?"}}),
                (5, 9, {"nombre": "sin-prisa", "gancho": "22 horas. Trabajas 15 minutos", "gancho_resaltar": "15 minutos", "portada_titulo": "Pan sin prisa",
                        "tomas": [{"x": 0.448, "y": 0.37, "zoom": 1.2}, {"x": 0.448, "y": 0.37}, {"x": 0.448, "y": 0.37, "zoom": 1.3}, {"x": 0.448, "y": 0.37}, {"x": 0.448, "y": 0.37, "zoom": 1.15}],
                        "intro": {"texto": "Hoy te enseño el paso que casi nadie cuenta. No se ve, porque pasa de noche."}}),
            ],
            "datos": {"de_quien": {"es": "propio"}, "gancho_forma": "golpe", "firma": "Nora (inventada)"},
            "voz": None,
        },
    }


PROYECTOS = {}
if __name__ != "__main__" or "--hacer" not in sys.argv:
    PROYECTOS = _proyectos()


def poner(destino: Path, cual: str, formato: str) -> Path:
    """Dibuja el video largo, sus voces y su `cortes.json`."""
    import dibujo

    p = PROYECTOS[cual]
    dir_ = destino / cual
    dir_.mkdir(parents=True, exist_ok=True)
    fuente = dir_ / "fuentes" / "tema" / "video.mp4"
    fuente.parent.mkdir(parents=True, exist_ok=True)
    ya = dir_ / "oido.json"
    seg = json.loads(ya.read_text(encoding="utf-8"))["fuente"] if ya.exists() and fuente.exists() \
        else dibujo.video(fuente, p["sitio"], p["gente"], p["guion"])
    oido, cortes = {"fuente": seg}, []
    for n, (a, b, c) in enumerate(p["cortes"], 1):
        c = json.loads(json.dumps(c))
        # Cada toma entra con quien empieza a hablar, un punto antes; el corte, con aire a los dos lados.
        c["tomas"] = [{"desde": round(seg[a + k]["start"] - 0.12, 2), **t} for k, t in enumerate(c["tomas"])]
        if x := c.get("contexto"):
            x["en"] = round(seg[x.pop("frase")]["start"], 2)
        for plano in (c.get("intro") or {}).get("planos", []):
            plano["desde"] = round(seg[plano.pop("frase")]["start"] + 0.1, 2)
        cortes.append({"desde": round(max(seg[a]["start"] - 0.2, 0), 2), "hasta": round(seg[b]["end"] + 0.3, 2), **c})
        for pieza in ("intro", "cierre"):
            if p["voz"] and (c.get(pieza) or {}).get("texto"):
                oido[f"{n}-{pieza}"] = _voz(dir_, f"{n}-{c['nombre']}-{pieza}", c[pieza]["texto"], p["voz"])
    datos = {"fuente": "fuentes/tema/video.mp4", "formato": formato, **p["datos"], "cortes": cortes}
    if p.get("musica"):
        datos["musica"] = "fuentes/musica.wav"
        dibujo.musica(dir_ / "fuentes" / "musica.wav")
    if p["voz"] and "compilacion" in datos:
        oido["final"] = _voz(dir_, "compilacion-cierre", datos["compilacion"]["cierre"]["texto"], p["voz"])
    (dir_ / "cortes.json").write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (dir_ / "oido.json").write_text(json.dumps(oido, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (dir_ / "guion.md").write_text("# Proyecto de prueba\n\nTodo es inventado: la gente, los sitios y los datos.\n", encoding="utf-8")
    return dir_


def _voz(dir_: Path, nombre: str, texto: str, como: tuple[float, float]) -> list[dict]:
    import dibujo
    import numpy as np

    onda, seg = [], []
    for k, f in enumerate(re.findall(r"[^.!?]+[.!?]*", texto)):
        a = sum(map(len, onda)) / dibujo.TASA
        frase = dibujo.hablar(f.strip(), *como, k + 90, 6.2)
        onda += [frase, np.zeros(int(0.22 * dibujo.TASA))]
        seg.append({"start": round(a, 2), "end": round(a + len(frase) / dibujo.TASA, 2), "text": f.strip()})
    dibujo.escribir_wav(dir_ / "fuentes" / "voz" / f"{nombre}.wav", np.concatenate(onda))
    return seg


def cuadros(carpeta: Path) -> Path:
    """El gancho, la introducción, el contexto, un clip con subtítulos, el comentario y una unión de la compilación."""
    todo = poner(carpeta, "entrevista", "vertical")
    dirs = {}
    for f in ("vertical", "horizontal"):
        dirs[f] = carpeta / "cuadros" / f
        shutil.rmtree(dirs[f], ignore_errors=True)
        shutil.copytree(todo, dirs[f], ignore=shutil.ignore_patterns("out", "editor", "revision", "portada"))
        datos = json.loads((todo / "cortes.json").read_text(encoding="utf-8"))
        datos |= {"formato": f, "cortes": datos["cortes"][:2]}
        datos["compilacion"]["orden"] = [2, 1]
        (dirs[f] / "cortes.json").write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")
    pasos = [subprocess.Popen([sys.executable, "-I", "-B", "-X", "utf8", __file__, str(d), "--hacer", *(["--compilacion"] if f == "horizontal" else [])])
             for f, d in dirs.items()]
    if any([p.wait() for p in pasos]):
        sys.exit("✗ no salió: mira lo de arriba")

    def doc(d: Path, clip: str) -> dict:
        return json.loads((d / "editor" / clip / "recortes.json").read_text(encoding="utf-8"))

    def fila(lista: list[dict], que: str, n: int = 0) -> dict:
        return [x for x in lista if x["id"].startswith(que)][n]

    van = []
    for f, d in dirs.items():
        uno, dos = doc(d, "1-el-barco"), doc(d, "2-la-nota")
        sub = uno["subtitulos"][-3]
        van += [(f, d, "1-el-barco", 0.55, "gancho"), (f, d, "2-la-nota", fila(dos["textos"], "comentado")["desde"] + 0.8, "introduccion"),
                (f, d, "1-el-barco", fila(uno["imagenes"], "contexto")["desde"] + 2, "contexto"),
                (f, d, "1-el-barco", (sub["inicio"] + sub["fin"]) / 2, "subtitulos"),
                (f, d, "1-el-barco", fila(uno["imagenes"], "comentario")["desde"] + 1.8, "comentario")]
    d = dirs["horizontal"]
    van.append(("horizontal", d, "compilacion", fila([x for x in doc(d, "compilacion")["textos"] if x["texto"].lower() == "el barco parado"], "capitulo")["desde"] + 0.5, "union"))
    for k, (f, d, clip, t, que) in enumerate(van):
        subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", "-ss", f"{t:.2f}", "-i", str(d / "out" / "redes" / f"{clip}.mp4"), "-frames:v", "1",
                        str(carpeta / "cuadros" / f"{f}-{que}.png")], check=True)
    from PIL import Image

    hoja = Image.new("RGB", (1980, 1480), (24, 24, 24))
    x = 0
    for f, _, _, _, que in van[:5]:
        hoja.paste(Image.open(carpeta / "cuadros" / f"{f}-{que}.png").resize((390, 693)), (x, 0))
        x += 397
    for k, (f, _, _, _, que) in enumerate(van[5:]):
        hoja.paste(Image.open(carpeta / "cuadros" / f"{f}-{que}.png").resize((655, 368)), (k % 3 * 662, 710 + k // 3 * 380))
    hoja.save(carpeta / "cuadros" / "hoja.png")
    return carpeta / "cuadros" / "hoja.png"


def hacer(proyecto: Path, args: list[str]) -> None:
    """`hacer.py` con lo oído ya puesto: por el nombre de cada archivo se sabe qué trozo del video es."""
    sys.path.insert(0, str(SKILLS / "video-base" / "scripts"))
    import hermit

    oido = json.loads((proyecto / "oido.json").read_text(encoding="utf-8"))
    datos = json.loads((proyecto / "cortes.json").read_text(encoding="utf-8"))

    def transcribir(v: Path) -> dict:
        orden = (datos.get("compilacion") or {}).get("orden") or []
        if v.stem == "final-voz":
            return {"segmentos": oido["final"]}
        cap = re.match(r"cap(\d+)", v.stem)
        n = orden[int(cap[1]) - 1] if cap else int(re.search(r"corte-(\d+)", v.as_posix())[1])
        if pieza := re.search(r"-(intro|cierre)-voz$", v.stem):
            return {"segmentos": oido[f"{n}-{pieza[1]}"]}
        c = datos["cortes"][n - 1]
        a, b = float(c["desde"]), float(c["hasta"])
        return {"segmentos": [{"start": s["start"] - a, "end": s["end"] - a, "text": s["text"]} for s in oido["fuente"] if s["start"] >= a and s["end"] <= b]}

    hermit.transcribir = transcribir
    programa = SKILLS / "video-clips" / "scripts" / "hacer.py"
    sys.argv = [str(programa), "--en", str(proyecto), *args]
    runpy.run_path(str(programa), run_name="__main__")


if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1].startswith("--"):
        sys.exit(__doc__)
    carpeta = Path(sys.argv[1]).resolve()
    if "--hacer" in sys.argv:
        hacer(carpeta, [a for a in sys.argv[2:] if a != "--hacer"])
    elif "--cuadros" in sys.argv:
        print(cuadros(carpeta))
    else:
        formato = sys.argv[sys.argv.index("--formato") + 1] if "--formato" in sys.argv[:-1] else "vertical"
        for cual in [x for x in sys.argv[2:] if x in PROYECTOS] or PROYECTOS:
            print(poner(carpeta, cual, formato))
