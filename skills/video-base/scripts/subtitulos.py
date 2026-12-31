"""
Subtítulos karaoke para los estilos que no tienen plantilla propia (motivacional, crimen, top). Se corre desde la
raíz del proyecto:

    python <base>/scripts/subtitulos.py <video.mp4> <salida.mp4> --voz public/voz.wav
        [--formato vertical|horizontal] [--estilo minimal|top|archivo|varela|crimen] [--offset 0] [--hasta <seg>]

Toma los tiempos de la voz (`--voz`, la pista ya masterizada; si no se pasa, el audio del propio vídeo) y los pasa por
el Whisper de Hermit. Escribe los subtítulos palabra a palabra en ASS —cada palabra se pinta en el color del estilo
mientras se dice— y los quema sobre el vídeo. Deja el `.ass` al lado de la salida, por si hay que retocar.

`--offset` retrasa los subtítulos (segundos): para vídeos que abren con una tarjeta o un plano sin voz antes de que
empiece la narración. El audio del vídeo no se toca, salvo que no tenga pista y sí `--voz`: entonces la voz entra como
audio de la salida. `--hasta` los corta en ese segundo: para cuando el final es una tarjeta de marca y el karaoke
caería encima de sus textos.

Los estilos (cada uno con su tipografía de `../assets/fonts`, quemada con `fontsdir`, no con la del sistema):
- `minimal`: Bebas Neue, blanco puro, palabra activa en blanco cálido apenas más cálido.
- `crimen`: Courier Prime, blanco con contorno marcado y palabra activa en ámbar, como las fechas y sellos de un expediente.
- `top`: Anton, blanco grande, palabra activa en amarillo puro. El golpe de cuenta regresiva.
- `archivo`: Archivo Black, blanco condensado, palabra activa en rojo. El titular de cartel.
- `varela`: Varela Round, blanco suave, palabra activa en cyan. Cercano y limpio.
- `centro` (deprecado, solo por cortes.json viejos): el minimal en el centro del cuadro (Alignment 5).
"""

import json
import re
import subprocess
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
BASE = Path(__file__).resolve().parent
PROYECTO = Path.cwd()
sys.path.append(str(BASE))  # al final: esto lo importan los estilos
from anchos_fuentes import ARCHIVOS
from hermit import encoder_para, transcribir  # el Python de Hermit y Whisper, y el encoder de video, de video-base
from medidas import mide

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
# Palabras por línea, tipografía propia (`archivo` en assets/fonts, `fuente` es el nombre de familia ASS) y color de la
# palabra activa (ASS: &HAABBGGRR). `tam_v`/`tam_h` son la altura de la letra como fracción del ancho, por formato.
# Las toman también los estilos duplicados: aquí no se quita nada, ni se añade lo que les cambie las líneas.
FUENTES = BASE.parent / "assets" / "fonts"
ESTILOS = {
    "minimal": {"palabras": 4, "fuente": "Bebas Neue", "archivo": "BebasNeue-Regular.ttf", "negrita": -1, "acento": "&H00E6F4FF", "tinta": "&H00FFFFFF", "espaciado": 1, "contorno": 0.10, "sombra": 0.04, "tam_v": 0.072, "tam_h": 0.044},
    # `centro` es minimal en posición: ASS Alignment 5 (medio-centro) en vez del 2 (abajo) de los demás.
    "centro": {"palabras": 4, "fuente": "Bebas Neue", "archivo": "BebasNeue-Regular.ttf", "negrita": -1, "acento": "&H00E6F4FF", "tinta": "&H00FFFFFF", "espaciado": 1, "contorno": 0.10, "sombra": 0.04, "tam_v": 0.072, "tam_h": 0.044, "alineacion": 5},
    "crimen": {"palabras": 3, "fuente": "Courier Prime", "archivo": "CourierPrime-Bold.ttf", "negrita": -1, "acento": "&H0042B0FF", "tinta": "&H00FFFFFF", "espaciado": 0, "contorno": 0.14, "sombra": 0.08, "tam_v": 0.062, "tam_h": 0.037},
    "top": {"palabras": 3, "fuente": "Anton", "archivo": "Anton-Regular.ttf", "negrita": -1, "acento": "&H0000FFFF", "tinta": "&H00FFFFFF", "espaciado": 0, "contorno": 0.12, "sombra": 0.06, "tam_v": 0.070, "tam_h": 0.042},
    "archivo": {"palabras": 3, "fuente": "Archivo Black", "archivo": "ArchivoBlack-Regular.ttf", "negrita": -1, "acento": "&H004D4DFF", "tinta": "&H00FFFFFF", "espaciado": 0, "contorno": 0.12, "sombra": 0.06, "tam_v": 0.070, "tam_h": 0.042},
    "varela": {"palabras": 4, "fuente": "Varela Round", "archivo": "VarelaRound-Regular.ttf", "negrita": -1, "acento": "&H00EED322", "tinta": "&H00FFFFFF", "espaciado": 1, "contorno": 0.10, "sombra": 0.04, "tam_v": 0.072, "tam_h": 0.044},
    # `propio` (video-propio): Varela Round —la misma de las tarjetas y subtítulos de escena de la plantilla—,
    # más pequeña que los títulos y **por encima de la zona de títulos** (estos viven a partir del 17 % del
    # borde inferior en vertical y 9 % en horizontal; el `minimal` a 21 %/10 % se les montaba encima).
    "propio": {"palabras": 4, "fuente": "Varela Round", "archivo": "VarelaRound-Regular.ttf", "negrita": -1, "acento": "&H00C8F08E", "tinta": "&H00FFFFFF", "espaciado": 1, "contorno": 0.12, "sombra": 0.05, "tam_v": 0.054, "tam_h": 0.033, "margen_v": 0.32, "margen_h": 0.30},
}


def tiene_audio(video: Path) -> bool:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(video)], capture_output=True, text=True)
    return bool(r.stdout.strip())


def segundos(texto: str) -> float:
    return float(texto.replace(",", "."))


def tiempo(s: float) -> str:
    cs = max(round(s * 100), 0)
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def palabras_tiempo(segmentos: list[dict], offset: float) -> list[tuple[float, float, str]]:
    """Cada palabra con su tiempo: dentro del segmento se reparte por lo largo de cada una."""
    salida = []
    for s in segmentos:
        palabras = [p for p in re.findall(r"\S+", s.get("text", "")) if p.strip()]
        if not palabras:
            continue
        peso = [len(re.sub(r"[^\wáéíóúñü]", "", p.lower())) or 1 for p in palabras]
        total = sum(peso)
        t = s["start"] + offset
        for p, w in zip(palabras, peso):
            fin = t + (s["end"] - s["start"]) * w / total
            salida.append((t, fin, p))
            t = fin
    return salida


# Un signo que quedó solo, entre espacios: los que abren van con la palabra que sigue; los demás, con la de antes.
# La raya, con la que sigue solo si abre lo que se dice.
ABRE = re.compile(r"[¿¡«“‘(\[]+")
RAYA = re.compile(r"[–—-]+")
SIGNOS = re.compile(r"[¿¡«“‘(\[\"'’”»)\].,;:!?…–—-]+")


def _con_sus_signos(palabras: list[tuple[float, float, str]]) -> list[tuple[float, float, str]]:
    """Las palabras sin lo que ASS leería como órdenes (llaves y barras invertidas) y sin ningún signo suelto."""
    fuera: list[tuple[float, float, str]] = []
    abre: tuple[float, str] | None = None
    for ini, fin, texto in palabras:
        w = re.sub(r"[{}\\]", "", texto).strip()
        if not w:
            continue
        if ABRE.fullmatch(w) or (RAYA.fullmatch(w) and (not fuera or fuera[-1][2][-1] in ".!?…:")):
            abre = (abre[0], abre[1] + w) if abre else (ini, w)
        elif SIGNOS.fullmatch(w):
            if fuera:
                antes = fuera.pop()
                fuera.append((antes[0], fin, antes[2] + w))
        else:
            fuera.append((abre[0], fin, abre[1] + w) if abre else (ini, fin, w))
            abre = None
    return fuera


def palabras_vistas(grupo: list[tuple[float, float, str]], punto: bool = True) -> list[tuple[float, float, str]]:
    """
    Las palabras de una línea de `grupos_de_lineas` como se pintan: cada una con sus signos, y la última sin la coma
    ni el punto y coma con que acaba la línea (`punto=False`: tampoco el punto). Los dos puntos se quedan: la línea
    siempre se corta tras ellos. Todo estilo dibuja sus subtítulos con esto, y así se miden.
    """
    if not grupo:
        return []
    *antes, (ini, fin, texto) = grupo
    return [*antes, (ini, fin, texto.rstrip(",;" if punto else ".,;"))]


def linea(texto: str) -> str:
    """Solo para los estilos duplicados por el usuario, que la importan: lo nuevo dibuja con `palabras_vistas`."""
    return re.sub(r"[{}\\]", "", texto).strip(" ,;:!?¡¿")


def partir_palabra(texto: str, maximo: float, ancho_de) -> list[str]:
    """Una palabra que sola no cabe en la línea (un enlace, un hashtag) se parte en trozos que sí,
    midiendo carácter a carácter con la fuente real del estilo."""
    trozos: list[str] = []
    actual = ""
    for ch in texto:
        if actual and ancho_de(actual + ch) > maximo:
            trozos.append(actual)
            actual = ch
        else:
            actual += ch
    if actual:
        trozos.append(actual)
    # Los signos del final no se quedan solos en el último trozo.
    while len(trozos) > 1 and SIGNOS.fullmatch(trozos[-1]) and len(trozos[-2]) > 1:
        trozos[-2:] = [trozos[-2][:-1], trozos[-2][-1] + trozos[-1]]
    return trozos


def grupos_de_lineas(palabras: list[tuple[float, float, str]], estilo: dict, ancho: int, alto: int) -> list[list[tuple[float, float, str]]]:
    """
    Las palabras en líneas de hasta `estilo["palabras"]` palabras y del ancho útil, cortando también tras
    puntuación de cierre: la línea nunca se sale del cuadro, se parte en otra fila. Una palabra que sola no cabe
    (un enlace, un hashtag) se parte en trozos que sí, midiendo carácter a carácter con la fuente real del estilo.
    Devuelve grupos de (inicio, fin, texto), con el texto como se dijo: lo que se pinta de cada uno lo da
    `palabras_vistas`. La usa `ass()` y el karaoke dentro de la composición de cada estilo.

    La línea se mide como se pinta. `estilo` dice lo que cambia su ancho: `mayusculas` si se pinta así, `punto`
    (False) si no lleva el del final, `juntas`, su `letter-spacing` en em, y `lados`, lo que deja libre a cada
    lado en px (60).
    """
    vertical = alto > ancho
    letra = round(ancho * (estilo["tam_v"] if vertical else estilo["tam_h"]))

    # El ancho de cada palabra con la fuente real del estilo (Pillow + su .ttf): ninguna línea puede
    # pasar del marco. Sin Pillow, con la tabla de `medidas.py`; una letra que no está en ella se estima por carácter.
    try:
        from PIL import ImageFont

        mide_letra = ImageFont.truetype(str(FUENTES / estilo["archivo"]), letra).getlength
    except Exception:
        suya = next((f for f, archivo in ARCHIVOS.items() if archivo == estilo["archivo"]), None)
        mide_letra = (lambda t: mide(t, letra, suya)) if suya else (lambda t: len(t) * letra * 0.6)
    util = ancho - 2 * estilo.get("lados", 60)
    mayusculas, juntas, punto = estilo.get("mayusculas"), estilo.get("juntas", 0) * letra, estilo.get("punto", True)

    def ancho_de(texto: str) -> float:
        return mide_letra(texto.upper() if mayusculas else texto) + juntas * len(texto)

    def ancho_linea(grupo: list[tuple[float, float, str]]) -> float:
        return ancho_de(" ".join(w for _, _, w in palabras_vistas(grupo, punto)))

    # Primero se parten las palabras que solas no caben en el marco (enlaces, hashtags): cada trozo se
    # queda con su parte del tiempo de la palabra para que el karaoke no se desordene.
    medidas: list[tuple[float, float, str]] = []
    for p in _con_sus_signos(palabras):
        if ancho_linea([p]) <= util:
            medidas.append(p)
            continue
        t, fin, texto = p
        solo = palabras_vistas([p], punto)[0][2]
        trozos = partir_palabra(solo, util, ancho_de)
        total = sum(len(x) for x in trozos)
        for i, trozo in enumerate(trozos):
            ultimo = i == len(trozos) - 1
            fin_t = fin if ultimo else t + (fin - p[0]) * len(trozo) / total
            medidas.append((t, fin_t, trozo + texto[len(solo):] if ultimo else trozo))
            t = fin_t

    # Agrupar en líneas de hasta `palabras` palabras y del ancho útil, cortando también tras
    # puntuación de cierre: la línea nunca se sale del cuadro, se parte en otra fila.
    grupos: list[list[tuple[float, float, str]]] = []
    actual: list[tuple[float, float, str]] = []
    for p in medidas:
        if actual and (
            len(actual) >= estilo["palabras"]
            or ancho_linea([*actual, p]) > util
            or re.search(r"[.!?…:;]$", actual[-1][2])
        ):
            grupos.append(actual)
            actual = []
        actual.append(p)
    if actual:
        grupos.append(actual)
    return grupos


def ass(palabras: list[tuple[float, float, str]], estilo: dict, ancho: int, alto: int) -> str:
    """Un Dialogue por grupo de palabras. Cada una lleva el acento solo mientras se dice, como en la capa del Editor:
    `\\t` cambia su color al empezar y al acabar. Con `\\k` lo llevarían las que faltan por decir."""
    vertical = alto > ancho
    letra = round(ancho * (estilo["tam_v"] if vertical else estilo["tam_h"]))
    margen = round(alto * estilo.get("margen_v" if vertical else "margen_h", 0.21 if vertical else 0.10))
    contorno = max(round(letra * estilo["contorno"]), 1)
    sombra = max(round(letra * estilo["sombra"]), 1)
    cabeza = (
        "[Script Info]\nScriptType: v4.00+\n"
        f"PlayResX: {ancho}\nPlayResY: {alto}\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n"
        "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Sub,{estilo['fuente']},{letra},{estilo['tinta']},{estilo['tinta']},&H00000000,&H96000000,{estilo['negrita']},0,0,0,100,100,{estilo['espaciado']},0,1,{contorno},{sombra},{estilo.get('alineacion', 2)},60,60,{margen},1\n\n"
        "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )

    lineas = []
    for g in grupos_de_lineas(palabras, {**estilo, "mayusculas": True}, ancho, alto):
        partes = []
        cero = round(g[0][0] * 100)
        for ini, fin, w in palabras_vistas(g):
            # `\t` cuenta en ms desde que sale la línea. Cada cambio dura 1 ms y acaba en el segundo de la palabra; la
            # que abre la línea ya sale con el acento. `\k1` no pinta nada: hace que libass dibuje cada palabra aparte.
            # Sin él junta las del mismo color, y la línea tiembla menos de un píxel cada vez que el acento pasa.
            a = (round(ini * 100) - cero) * 10
            b = max((round(fin * 100) - cero) * 10, a + 10)
            entra = f"\\1c{estilo['tinta']}&\\t({a - 1},{a},\\1c{estilo['acento']}&)" if a > 0 else f"\\1c{estilo['acento']}&"
            partes.append(f"{{\\k1{entra}\\t({b - 1},{b},\\1c{estilo['tinta']}&)}}{w.upper()} ")
        lineas.append(f"Dialogue: 0,{tiempo(g[0][0])},{tiempo(g[-1][1])},Sub,,0,0,0,,{''.join(partes).rstrip()}")
    return cabeza + "\n".join(lineas) + "\n"


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) < 2:
        sys.exit(__doc__)
    video, salida = Path(args[0]), Path(args[1])
    formato = "vertical"
    estilo = "minimal"
    acento = None
    voz = None
    offset = 0.0
    hasta = None
    i = 1
    while i < len(sys.argv):
        a = sys.argv[i]
        if a == "--formato":
            formato = sys.argv[i + 1]
            i += 1
        elif a == "--estilo":
            estilo = sys.argv[i + 1]
            i += 1
        elif a == "--acento":
            acento = sys.argv[i + 1]
            i += 1
        elif a == "--voz":
            voz = Path(sys.argv[i + 1])
            i += 1
        elif a == "--offset":
            offset = segundos(sys.argv[i + 1])
            i += 1
        elif a == "--hasta":
            hasta = segundos(sys.argv[i + 1])
            i += 1
        i += 1
    if formato not in FORMATOS:
        sys.exit('--formato es "vertical" u "horizontal".')
    if estilo not in ESTILOS:
        sys.exit(f'--estilo es uno de: {", ".join(ESTILOS)}.')
    estilo_sub = dict(ESTILOS[estilo])
    if acento is not None:
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", acento):
            sys.exit('--acento es un color #RRGGBB (por ejemplo #ffe600).')
        # ASS guarda &HAABBGGRR: el #RRGGBB se da la vuelta.
        estilo_sub["acento"] = "&H00" + acento[5:7] + acento[3:5] + acento[1:3]
    if not video.is_file():
        sys.exit(f"No existe {video}.")

    ancho, alto = FORMATOS[formato]
    salida.parent.mkdir(parents=True, exist_ok=True)
    ass_path = salida.with_suffix(".ass")

    # Los tiempos salen de la voz (o del audio del vídeo si no se pasa --voz).
    if voz is not None:
        if not voz.is_file():
            sys.exit(f"No existe {voz}.")
        datos = transcribir(voz)
    elif tiene_audio(video):
        datos = transcribir(video)
    else:
        sys.exit("El vídeo no tiene audio y no se pasó --voz: no hay de dónde sacar los tiempos.")

    segmentos = datos.get("segmentos", [])
    if not segmentos:
        sys.exit("El Whisper no oyó voz: sin tiempos no hay subtítulos.")
    palabras = palabras_tiempo(segmentos, offset)
    if hasta is not None:
        # Nada de karaoke a partir de ese segundo: la palabra que lo cruza se corta ahí y las demás no entran.
        palabras = [(ini, min(fin, hasta), texto) for ini, fin, texto in palabras if ini < hasta]
    ass_path.write_text(ass(palabras, estilo_sub, ancho, alto), encoding="utf-8-sig", newline="\n")

    # Desde la carpeta de salida: la ruta absoluta de `subtitles` en Windows (C:\…) rompe su sintaxis. `fontsdir` va
    # entre comillas y con los dos puntos escapados (C\:) para que el parser del filtro no lo parta.
    fuentes = "'" + FUENTES.as_posix().replace(":", "\\:") + "'"
    entradas = ["-i", video.name]
    maps = ["-map", "0:v"]
    if voz is not None and not tiene_audio(video):
        entradas += ["-i", str(voz)]
        maps += ["-map", "1:a"]
    else:
        maps += ["-map", "0:a?"]
    subprocess.run(
        ["ffmpeg", "-nostdin", "-y", "-v", "error", *entradas, *maps,
         "-vf", f"subtitles={ass_path.name}:fontsdir={fuentes}:charenc=UTF-8",
         # El de hardware si ganó la medida y abre hoy; si no, libx264 (Spec 21.E).
         *encoder_para(ancho, alto, 18),
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", salida.name],
        cwd=salida.parent, check=True,
    )
    print(f"Listo: {salida}")
    print(f"Subtítulos ({estilo}, {len(segmentos)} segmentos): {ass_path}")


if __name__ == "__main__":
    main()
