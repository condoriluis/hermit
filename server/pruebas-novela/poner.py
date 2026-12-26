"""poner.py — dibuja dos novelas inventadas, de tres partes cada una, para mirar cómo se montan y se juntan. No genera nada con
ningún servicio: figuras planas con Pillow, un tono en lugar de cada voz y la transcripción de ese tono.

    python server/pruebas-novela/poner.py <carpeta>

Deja `<carpeta>/devnovela/parte-1..3` (vertical) y `<carpeta>/novela-clips/parte-1..3` (horizontal). Ver `LEEME.md`.
"""
import json
import math
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

BASE = Path(__file__).resolve().parents[2] / "skills" / "video-base"
sys.path.append(str(BASE / "scripts"))
FPS, LARGO = 24, 8
LETRA = str(BASE / "assets" / "fonts" / "ArchivoBlack-Regular.ttf")
# Cabeza, ropa, signo de la frente y tono de su «voz».
QUIEN = {"pit": ((74, 105, 140), (226, 170, 72), "3", 150), "jota": ((214, 150, 40), (120, 70, 40), "{ }", 210),
         "cubo": ((30, 92, 110), (210, 180, 140), ":80", 120)}
LUGAR = {"oficina": ((236, 214, 184), (196, 150, 110)), "sotano": ((40, 52, 74), (22, 30, 46))}
# Lo que mide la cabeza de quien habla y de quien escucha, y a qué altura van, según el plano.
PLANO = {"entero": (0.13, 0.12, 0.50), "medio": (0.2, 0.15, 0.50), "primer plano": (0.3, 0.13, 0.52)}
SEGUNDOS_PALABRA = 0.42

# Título, cuánto suena, escenas y edición. Una escena: lugar, plano, quién a la izquierda, quién a la derecha, quién habla y su línea.
VIDEOS = {
    "devnovela": ("vertical", [
        ("PRUEBA El servidor heredado · Parte 1 · El testamento", 0.5, [
            ("oficina", "medio", "pit", "jota", "pit", "Tu firma está en la última hoja"),
            ("oficina", "medio", "pit", "jota", "jota", "El abuelo dejó el servidor a uno solo de nosotros y no fui yo"),
            ("oficina", "primer plano", "pit", "jota", "pit", "Mientes"),
            ("sotano", "entero", "pit", "jota", "jota", "Lo apagué la noche que él desapareció porque alguien seguía escribiendo desde aquí"),
            ("sotano", "medio", "pit", "jota", "pit", "Continuará en la parte dos")],
         {"musica": [("esc-01", "enredo"), ("esc-04", "tension")], "golpes": ["esc-03"]}, "esc-02"),
        ("PRUEBA El servidor heredado · Parte 2 · La copia del sótano", 1.0, [
            ("sotano", "medio", "pit", "jota", "jota", "Lo apagué la noche que él desapareció porque alguien seguía escribiendo desde aquí"),
            ("sotano", "entero", "cubo", "pit", "cubo", "Ese servidor nunca se apagó"),
            ("sotano", "medio", "cubo", "pit", "cubo", "Yo guardé una copia entera debajo de esta escalera y la cuidé once años"),
            ("sotano", "primer plano", "cubo", "pit", "pit", "Once años cobrando por algo nuestro")],
         {"musica": [("esc-01", "tension")], "golpes": ["esc-04"]}, "esc-03"),
        ("PRUEBA El servidor heredado · Parte 3 · Quién apagó la luz", 0.25, [
            ("oficina", "medio", "pit", "cubo", "pit", "En el capítulo anterior nadie dijo la verdad"),
            ("oficina", "medio", "pit", "cubo", "pit", "El abuelo está vivo y escribe cada noche desde esa máquina que tú guardas"),
            ("oficina", "primer plano", "pit", "cubo", "cubo", "Entonces la firma no es suya"),
            ("oficina", "medio", "pit", "cubo", "pit", "Es mía y mañana lo sabrá toda la familia")],
         {"musica": [("esc-01", "tension"), ("esc-04", "pena")], "golpes": []}, "esc-02")]),
    "novela-clips": ("horizontal", [
        ("PRUEBA La panadería · Parte 1 · La receta robada", 0.9, [
            ("oficina", "medio", "cubo", "jota", "cubo", "Esa receta es de mi madre"),
            ("oficina", "medio", "cubo", "jota", "jota", "Tu madre la copió del cuaderno que tienes ahí en la mano"),
            ("oficina", "primer plano", "cubo", "jota", "cubo", "Este cuaderno se quemó"),
            ("sotano", "entero", "cubo", "jota", "jota", "Se quemó el horno viejo pero alguien sacó el cuaderno antes")],
         {"musica": [("esc-01", "enredo"), ("esc-03", "tension")], "golpes": ["esc-03"]}, "esc-02"),
        ("PRUEBA La panadería · Parte 2 · El horno viejo", 0.3, [
            ("sotano", "medio", "cubo", "jota", "jota", "Se quemó el horno viejo pero alguien sacó el cuaderno antes"),
            ("sotano", "medio", "pit", "cubo", "pit", "El horno no se quemó solo yo cerré la puerta y me quedé mirando"),
            ("sotano", "primer plano", "pit", "cubo", "cubo", "Tú avisaste al banco")],
         {"musica": [("esc-01", "tension")], "golpes": ["esc-03"]}, "esc-02"),
        ("PRUEBA La panadería · Parte 3 · El último pan", 0.6, [
            ("oficina", "entero", "pit", "cubo", "pit", "Avisé porque la deuda era de tu padre y nadie en esta casa quería verla"),
            ("oficina", "medio", "pit", "cubo", "cubo", "Quédate con la receta"),
            ("oficina", "primer plano", "pit", "cubo", "pit", "No vale nada le falta el último paso")],
         {"musica": [("esc-01", "pena")], "golpes": []}, "esc-01")]),
}


def sitios(ancho: int, plano: str) -> tuple[float, float]:
    return (ancho * (0.27 if ancho > 1000 else 0.29), ancho * (0.73 if ancho > 1000 else 0.75))


def cuadro(ancho: int, alto: int, escena: tuple, t: float, hablando: bool) -> Image.Image:
    lugar, plano, izq, der, habla, _ = escena
    pared, suelo = LUGAR[lugar]
    im = Image.new("RGB", (ancho, alto), pared)
    d = ImageDraw.Draw(im)
    d.rectangle((0, int(alto * 0.72), ancho, alto), fill=suelo)
    for k in range(4):
        d.rounded_rectangle((ancho * (0.05 + 0.25 * k), alto * 0.1, ancho * (0.22 + 0.25 * k), alto * 0.42), 20, fill=tuple(int(x * 0.88) for x in pared))
    m, grande, chico, sube = min(ancho, alto), *PLANO[plano]
    # Quien habla va delante; el lado de cada uno no cambia.
    for i, (q, x) in sorted(enumerate(zip((izq, der), sitios(ancho, plano))), key=lambda p: p[1][0] == habla):
        cabeza, ropa, signo, _ = QUIEN[q]
        suyo = q == habla
        r = m * (grande if suyo else chico)
        x, y = x + math.sin(t * 1.3 + i) * m * 0.01, alto * sube + math.sin(t * 2 + i) * m * 0.008
        d.rounded_rectangle((x - r * 0.8, y + r * 0.9, x + r * 0.8, alto * 0.97), int(r * 0.3), fill=ropa)
        d.rounded_rectangle((x - r, y - r, x + r, y + r), int(r * 0.45), fill=cabeza)
        d.text((x, y - r * 0.6), signo, font=ImageFont.truetype(LETRA, int(r * 0.42)), anchor="mm", fill=tuple(min(255, int(v * 1.45)) for v in cabeza))
        mira = r * 0.06 * (1 if x < ancho / 2 else -1)
        for e in (-0.38, 0.38):
            d.ellipse((x + e * r - r * 0.17, y - r * 0.2, x + e * r + r * 0.17, y + r * 0.18), fill="white")
            d.ellipse((x + e * r - r * 0.07 + mira, y - r * 0.06, x + e * r + r * 0.07 + mira, y + r * 0.1), fill="black")
        abre = r * (0.05 + (0.16 * abs(math.sin(t * 11)) if suyo and hablando else 0))
        d.ellipse((x - r * 0.26, y + r * 0.5 - abre, x + r * 0.26, y + r * 0.5 + abre), fill=(60, 20, 20))
    return im


def acaba(texto: str) -> float:
    return round(0.4 + len(texto.split()) * SEGUNDOS_PALABRA, 3)


def clip(trabajo: tuple) -> None:
    salida, ancho, alto, escena, suena = trabajo
    fin, tono = acaba(escena[5]), QUIEN[escena[4]][3]
    voz = f"{suena}*between(t,0.4,{fin})*(0.5*sin(2*PI*{tono}*t)*(0.4+0.6*abs(sin(6.8*t)))+0.2*sin(2*PI*{tono * 3}*t))"
    pr = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{ancho}x{alto}", "-r", str(FPS), "-i", "pipe:0",
                           "-f", "lavfi", "-i", f"aevalsrc='{voz}':s=48000:d={LARGO}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                           "-pix_fmt", "yuv420p", "-c:a", "aac", "-t", str(LARGO), str(salida)], stdin=subprocess.PIPE)
    for n in range(FPS * LARGO):
        pr.stdin.write(cuadro(ancho, alto, escena, n / FPS, 0.4 < n / FPS < fin).tobytes())
    pr.stdin.close()
    if pr.wait():
        sys.exit(f"✗ FFmpeg no pudo con {salida}")


def edicion(ancho: int, escenas: list[tuple], cual: str) -> dict:
    """Lo que un montador hace sin pedir otro clip: cerrar el plano a mitad de la línea larga y enseñar a quien la escucha."""
    _, plano, izq, der, habla, texto = escenas[int(cual[-2:]) - 1]
    fin, centros = acaba(texto), dict(zip((izq, der), sitios(ancho, plano)))
    oye = der if habla == izq else izq

    def cerca(q: str, escala: float) -> list[dict]:
        tope = (escala - 1) / 2
        return [{"t": 0, "escala": escala, "x": round(max(-tope, min(tope, (0.5 - centros[q] / ancho) * escala)), 3), "y": 0}]
    # El corte cae entre dos palabras, con los tiempos que les da el montaje: la que se parte pierde su subtítulo.
    import unir
    palabras = [w for s in unir.subs_de_segmentos([{"start": 0.4, "end": fin, "text": texto}]) for w in s["palabras"]]
    parte = min((w["s"] for w in palabras), key=lambda s: abs(s - fin * 0.6))
    ids = [f"esc-{n:02d}" for n in range(1, len(escenas) + 1)]
    ids[ids.index(cual) + 1:ids.index(cual) + 1] = [f"{cual}-cerca", f"{cual}-oye"]
    return {"version": 2, "orden": ids, "clips": {
        cual: {"desde": 0, "hasta": round(parte + 0.03, 2)},
        f"{cual}-cerca": {"fuente": cual, "desde": parte, "hasta": round(fin + 0.15, 2), "keyframes": cerca(habla, 1.3)},
        f"{cual}-oye": {"fuente": cual, "desde": round(min(fin + 0.2, LARGO - 1.3), 2), "hasta": round(min(fin + 1.5, LARGO), 2), "silencio": True,
                        "keyframes": cerca(oye, 1.7)}}}


def main() -> None:
    raiz = Path(sys.argv[1]).resolve() if len(sys.argv) == 2 else sys.exit(__doc__)
    trabajos, partes = [], []
    for estilo, (formato, suyas) in VIDEOS.items():
        ancho, alto = (720, 1280) if formato == "vertical" else (1280, 720)
        for n, (titulo, suena, escenas, banda, larga) in enumerate(suyas, 1):
            d = raiz / estilo / f"parte-{n}"
            if d.exists():
                sys.exit(f"✗ {d} ya está: usa una carpeta vacía")
            for sub in ("clips", "dialogos", "revision"):
                (d / sub).mkdir(parents=True)
            filas = "".join(f"| {k} | {e[0]} | {e[2]}, {e[3]} | {e[1]} | habla {e[4]} | «{e[5]}» |\n" for k, e in enumerate(escenas, 1))
            (d / "guion.md").write_text(f"# {titulo}\n\n| N | Lugar | Quién sale | Plano | Qué hacen | Qué dicen |\n| --- | --- | --- | --- | --- | --- |\n{filas}",
                                        encoding="utf-8", newline="\n")
            for nombre, datos in (("elenco", {"elenco": "herramientas", "mundo": "taller", **({"aspecto_fijo": True} if n > 1 else {})}),
                                  ("banda", {"musica": [{"desde": a, "tono": b} for a, b in banda["musica"]], "golpes": banda["golpes"]}),
                                  ("recortes", edicion(ancho, escenas, larga))):
                (d / f"{nombre}.json").write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8", newline="\n")
            for k, e in enumerate(escenas, 1):
                (d / "dialogos" / f"esc-{k:02d}.txt").write_text(e[5], encoding="utf-8", newline="\n")
                trabajos.append((d / "clips" / f"esc-{k:02d}.mp4", ancho, alto, e, suena))
            partes.append((d, escenas))
    with ThreadPoolExecutor(max_workers=3) as ex:
        list(ex.map(clip, trabajos))
    import unir
    for d, escenas in partes:
        oido = {}
        for k, e in enumerate(escenas, 1):
            c, segs = d / "clips" / f"esc-{k:02d}.mp4", [{"start": 0.4, "end": acaba(e[5]), "text": e[5]}]
            oido[c.stem] = {"huella": unir._huella(c), "segmentos": segs, "fin": unir.corte(c, segs)}
        (d / "revision" / "transcripcion-clips.json").write_text(json.dumps(oido, ensure_ascii=False), encoding="utf-8", newline="\n")
    print(f"✓ {len(trabajos)} clips de prueba en {raiz}")


if __name__ == "__main__":
    main()
