# Exporta la presentación a PowerPoint, PDF, portada y vista previa.
# Uso: python exportar.py   (en la carpeta del hilo, donde está presentacion.json)
#
# Lee `presentacion.json`:
#   { "idioma": "es-419|en", "titulo": "...", "subtitulo": "...", "autor": "...",
#     "slides": [ { "tipo": "portada|seccion|contenido|cierre",
#                   "titulo": "...", "subtitulo": "...",
#                   "puntos": ["..."], "imagen": "diapositivas/02.png", "notas": "..." } ] }
# Escribe: presentacion.pptx, presentacion.pdf, portada.png (si no existe),
# vista-previa.html y exportado.json.
import base64
import io
import json
import os
import re
import sys
import tempfile
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'video-base' / 'scripts'))
import hermit  # noqa: E402,F401 — dice qué paquete falta
from PIL import Image, ImageDraw, ImageFont  # noqa: E402
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from fpdf import FPDF

from disco import guardar_json  # noqa: E402

# La paleta por defecto es la de Hermit; `presentacion.json` puede traer "acento" y "fondo"
# ("#RRGGBB") para heredar los colores de la marca o del equipo de quien presenta.
BG = (10, 14, 20)
PANEL = (17, 23, 34)
PANEL2 = (24, 33, 47)
LINEA = (38, 50, 70)
TEXTO = (230, 237, 247)
MUTED = (148, 163, 184)
ACENTO = (79, 140, 255)

ANCHO, ALTO = 13.333, 7.5  # diapositiva 16:9 en pulgadas

# Las palabras que pone este script, en el idioma de la presentación (`idioma` del JSON; sin él, español). `documento` es
# el idioma que se escribe dentro del .pptx y del .pdf: en español no se escribe ninguno, como siempre.
PALABRAS = {
    'es-419': {
        'lang': 'es',
        'documento': None,
        'presentacion': 'Presentación',
        'gracias': '¡Gracias!',
        'diapositivas': lambda n: f'{n} diapositivas',
    },
    'en': {
        'lang': 'en',
        'documento': 'en-US',
        'presentacion': 'Presentation',
        'gracias': 'Thank you',
        'diapositivas': lambda n: f'{n} slide' if n == 1 else f'{n} slides',
    },
}
P = PALABRAS['es-419']

# Las palabras fijas en español que no pueden quedar en una presentación en inglés, y qué escribir: las de arriba y las
# que enseña la guía. Cuentan solas en su texto o como etiqueta («Fuente: …»), nunca dentro de una frase: ahí pueden ser un
# nombre. No es una lista de palabras en español: un título que solo es el tema pasa.
_FIJAS_ES = [
    (r'(fuentes?)(\s*:.*)?', 'Source: …'),
    (r'(notas?)(\s*:.*)?', 'Note: …'),
    (r'(diapositiva \d+)(\s*:.*)?', 'Slide N'),
    (r'\d+ diapositivas?', 'N slides'),
    (r'presentación', 'Presentation, o mejor un título que diga algo'),
    (r'(muchas )?gracias( por (su|tu) atención)?', 'la idea con que cierras, o Thank you'),
    (r'primera parte', 'un título propio, p. ej. What one van can do'),
    (r'el problema', 'un título propio, o The problem'),
    (r'la solución', 'un título propio, o The solution'),
    (r'los números', 'un título propio, o The numbers'),
    (r'empieza hoy', 'Start today'),
]


def _en_ingles(texto):
    """Qué escribir en lugar de `texto` si es una palabra fija en español; '' si no lo es."""
    solo = str(texto).strip(' \t\n¡!¿?.…')
    return next((bien for malo, bien in _FIJAS_ES if re.fullmatch(malo, solo, re.IGNORECASE | re.DOTALL)), '')


def _hex(rgb):
    return '#%02x%02x%02x' % tuple(max(0, min(255, int(c))) for c in rgb)


def _parse_hex(s):
    """'#RGB' o '#RRGGBB' -> tupla; None si no es un color válido."""
    if not isinstance(s, str):
        return None
    s = s.strip().lstrip('#')
    if len(s) == 3:
        s = ''.join(c * 2 for c in s)
    if len(s) != 6:
        return None
    try:
        return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return None


def _lum(rgb):
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255


def _mezcla(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def aplicar_paleta(datos):
    """Fija la paleta global: la de Hermit por defecto, o la del JSON si trae
    "acento"/"fondo" válidos. Deriva paneles, líneas y texto del fondo (tema oscuro
    o claro) y separa el acento del fondo si no contrasta."""
    global BG, PANEL, PANEL2, LINEA, TEXTO, MUTED, ACENTO
    fondo = _parse_hex(datos.get('fondo')) or BG
    acento = _parse_hex(datos.get('acento')) or ACENTO
    # Si el acento no contrasta con el fondo, se aleja un punto.
    if abs(_lum(acento) - _lum(fondo)) < 0.22:
        acento = tuple(max(0, min(255, c + (70 if _lum(acento) < _lum(fondo) else -70))) for c in acento)
    BG = fondo
    ACENTO = acento
    if _lum(fondo) < 0.45:  # fondo oscuro: paneles más claros, texto claro
        PANEL = tuple(min(255, c + d) for c, d in zip(fondo, (7, 9, 14)))
        PANEL2 = tuple(min(255, c + d) for c, d in zip(fondo, (14, 19, 27)))
        LINEA = tuple(min(255, c + d) for c, d in zip(fondo, (28, 36, 50)))
        TEXTO, MUTED = (230, 237, 247), (148, 163, 184)
    else:  # fondo claro: paneles blanquecinos, texto oscuro
        PANEL = _mezcla(fondo, (248, 250, 253), 0.65)
        PANEL2 = _mezcla(fondo, (228, 234, 243), 0.5)
        LINEA = _mezcla(fondo, (110, 125, 150), 0.4)
        TEXTO, MUTED = (26, 34, 52), (100, 115, 135)


def aplicar_idioma(datos):
    """Fija el idioma de las palabras del script. Uno que no conoce se dice: saldría en español sin avisar."""
    global P
    idioma = datos.get('idioma') or 'es-419'
    if idioma not in PALABRAS:
        sys.exit(f'presentacion.json: "idioma" es {idioma!r} y solo puede ser "es-419" o "en" (sin él, español).')
    P = PALABRAS[idioma]
    if idioma == 'en':
        revisar_ingles(datos)


def revisar_ingles(datos):
    """Una presentación en inglés no sale con palabras fijas en español: las dice todas y no exporta nada."""
    textos = [(k, datos.get(k)) for k in ('titulo', 'subtitulo', 'tema', 'autor')]
    for i, s in enumerate(datos['slides'], 1):
        textos += [(f'diapositiva {i}, {k}', s.get(k)) for k in ('titulo', 'subtitulo', 'notas')]
        textos += [(f'diapositiva {i}, punto {j}', p) for j, p in enumerate(s.get('puntos') or [], 1)]
    malos = [f'  {donde}: «{t}» -> {_en_ingles(t)}' for donde, t in textos if t and _en_ingles(t)]
    if malos:
        sys.exit(
            'presentacion.json está en inglés ("idioma": "en") y trae palabras fijas en español. No se exportó nada: '
            'cámbialas y vuelve a correrlo.\n' + '\n'.join(malos)
        )


def leer_json():
    with open('presentacion.json', encoding='utf-8') as f:
        datos = json.load(f)
    if not datos.get('slides'):
        sys.exit('presentacion.json no tiene "slides".')
    return limpiar_datos(datos)


# Firmas de mojibake donde un byte UTF-8 ya se perdió como '?' (no hay decode posible).
# Salen de leer los bytes UTF-8 de un carácter con un código de un byte y pasarlos por
# otro que no tiene alguno de esos caracteres. Tres cadenas:
# A. latin-1 y luego cp1252, y B. cp1252 y luego latin-1: cada byte A0–FF queda igual y
#    cada 80–9F se vuelve «?», salvo el 9D en B (Windows lo lee en cp1252 como U+009D y
#    latin-1 lo conserva). Un E2 xx yy queda «â?» + yy y los 32 valores de xx chocan.
# C. cp1252 y luego solo el «€» (el byte 80) se vuelve «?»: lo demás de cp1252 queda.
#    Solo pierde algo un E2 80 yy, así que cada firma es de un solo carácter. Un E2 xx yy
#    con otro xx («â†’», «â„¢», «â‚¬») no pierde nada y lo deshace la lectura cp1252.
# Choques, y qué se elige:
# - «â?¢»: «•» (E2 80 A2, las tres) y «™» (E2 84 A2, A y B): gana «•», el de los puntos.
# - «â?¦», «â?¬», «â?\x9d»: en A y B, 32 caracteres cada una; gana el que usa un texto.
# - «–», «—», «“», «‘», «’» y «→» dan «â??» en A y B, con otros mil: eso no se toca.
# Las claves viejas «â?"», «â?T», «â?o» y «â?» no salen de ninguna cadena: se quitaron.
_MOJIBAKE = {
    'â?¢': '•',  # E2 80 A2 (A, B y C)
    'â?¦': '…',  # E2 80 A6 (A, B y C)
    'â?¬': '€',  # E2 82 AC (A y B)
    'â?\x9d': '”',  # E2 80 9D (B y C)
    'â?˜': '‘',  # E2 80 98 (C)
    'â?™': '’',  # E2 80 99 (C)
    'â?œ': '“',  # E2 80 9C (C)
    'â?“': '–',  # E2 80 93 (C)
    'â?”': '—',  # E2 80 94 (C)
}


def arreglar(t):
    """Deshace el mojibake típico: UTF-8 leído como latin-1 o cp1252 («â?¢», «Ã©», «â€™»).
    Si el texto trae esas marcas, se reinterpreta como UTF-8; si no se puede (un byte se
    perdió como '?'), se cambian las firmas conocidas, de la más larga a la más corta."""
    t = str(t)
    if 'â' in t or 'Ã' in t or 'Â' in t:
        for codigo in ('latin-1', 'cp1252'):
            try:
                return t.encode(codigo).decode('utf-8')
            except (UnicodeEncodeError, UnicodeDecodeError):
                pass
        for malo in sorted(_MOJIBAKE, key=len, reverse=True):
            t = t.replace(malo, _MOJIBAKE[malo])
    return t


def limpiar_datos(datos):
    """Arregla todos los textos del JSON de una vez (títulos, puntos, notas, imagen…)."""
    if isinstance(datos, str):
        return arreglar(datos)
    if isinstance(datos, list):
        return [limpiar_datos(x) for x in datos]
    if isinstance(datos, dict):
        return {k: limpiar_datos(v) for k, v in datos.items()}
    return datos


def esc(t):
    """Texto seguro para HTML: conserva acentos y símbolos (UTF-8), solo escapa HTML."""
    return escape(arreglar(t))


# Lo que las fuentes base de fpdf no tienen: se cambia por lo que sí, no por un '?'.
_TRADUCCION = str.maketrans({'—': '-', '–': '-', '“': '"', '”': '"', '‘': "'", '’': "'", '…': '...',
                             '•': '·', '→': '->', '←': '<-', '⇒': '=>', '✓': 'ok', '✔': 'ok'})


def limpio(t):
    """Texto seguro para las fuentes base de fpdf (latin-1) y sin caracteres de control. Los acentos se quedan:
    NUNCA se descomponen (NFKD rompería «é» en «e?»)."""
    t = ''.join(ch if ch == '\n' or ch.isprintable() else ' ' for ch in arreglar(t).translate(_TRADUCCION))
    return t.encode('latin-1', 'replace').decode('latin-1')


def envolver(draw, texto, fuente, ancho):
    """Parte `texto` en renglones que quepan en `ancho` píxeles."""
    palabras, lineas, actual = str(texto).split(), [], ''
    for p in palabras:
        prueba = f'{actual} {p}'.strip()
        if draw.textlength(prueba, font=fuente) <= ancho or not actual:
            actual = prueba
        else:
            lineas.append(actual)
            actual = p
    if actual:
        lineas.append(actual)
    return lineas


_RECORTES = {}


def imagen_169(ruta):
    """La imagen lista para una diapositiva 16:9: si no lo es (retrato, cuadrada, panorámica),
    se recorta al centro a 16:9 — una diapositiva nunca lleva una imagen deformada ni con
    bandas. Devuelve la ruta (la original si ya es 16:9, o un JPEG temporal del recorte)."""
    ruta = str(ruta)
    if ruta in _RECORTES:
        return _RECORTES[ruta]
    salida = ruta
    try:
        with Image.open(ruta) as im:
            w, h = im.size
            if abs((w / h) - (16 / 9)) / (16 / 9) > 0.08:
                # Recorte centrado a 16:9.
                objetivo = w / (16 / 9)
                if objetivo <= h:
                    top = (h - objetivo) / 2
                    caja = (0, top, w, top + objetivo)
                else:
                    objetivo_w = h * (16 / 9)
                    left = (w - objetivo_w) / 2
                    caja = (left, 0, left + objetivo_w, h)
                recorte = im.convert('RGB').crop(tuple(round(x) for x in caja))
                tmp = os.path.join(tempfile.gettempdir(), 'hermit-slide-' + str(abs(hash(ruta))) + '.jpg')
                recorte.save(tmp, 'JPEG', quality=90)
                salida = tmp
    except Exception:
        pass
    _RECORTES[ruta] = salida
    return salida


def cuadro_imagen(ruta, max_w, max_h):
    """Tamaño (ancho, alto) para meter la imagen en un cuadro sin deformarla ni salirse.
    `max_w`/`max_h` en pulgadas (pptx) o milímetros (pdf): la proporción es la misma."""
    try:
        with Image.open(imagen_169(ruta)) as im:
            razon = im.height / im.width
    except Exception:
        return max_w, max_w * 0.6
    w, h = max_w, max_w * razon
    if h > max_h:
        h, w = max_h, max_h / razon
    return w, h


# ---------- portada.png (16:9, para la galería) ----------

def fuente(tam):
    for ruta in (
        'C:/Windows/Fonts/segoeui.ttf',
        'C:/Windows/Fonts/arial.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        '/System/Library/Fonts/Supplemental/Arial.ttf',
    ):
        if os.path.exists(ruta):
            return ImageFont.truetype(ruta, tam)
    return ImageFont.load_default()


def portada(datos, slides):
    if os.path.exists('portada.png'):
        return 'portada.png'
    W, H = 1600, 900
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    # Franja de acento arriba y título centrado, como una diapositiva de portada.
    d.rectangle([0, 0, W, 10], fill=ACENTO)
    f_titulo = fuente(96)
    f_sub = fuente(44)
    f_pie = fuente(34)
    titulo = str(datos.get('titulo') or P['presentacion'])
    y = H // 2 - 140
    for linea in envolver(d, titulo, f_titulo, W - 220)[:3]:
        w = d.textlength(linea, font=f_titulo)
        d.text(((W - w) / 2, y), linea, font=f_titulo, fill=TEXTO)
        y += 118
    sub = datos.get('subtitulo') or datos.get('tema') or ''
    if sub:
        y += 20
        for linea in envolver(d, sub, f_sub, W - 320)[:2]:
            w = d.textlength(linea, font=f_sub)
            d.text(((W - w) / 2, y), linea, font=f_sub, fill=MUTED)
            y += 56
    pie = datos.get('autor') or P['diapositivas'](len(slides))
    w = d.textlength(str(pie), font=f_pie)
    d.text(((W - w) / 2, H - 110), str(pie), font=f_pie, fill=MUTED)
    img.save('portada.png')
    return 'portada.png'


# ---------- presentacion.pptx ----------

def pptx_color(rgb):
    return RGBColor(*rgb)


def a_pptx(datos, slides):
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(ANCHO), Inches(ALTO)
    vacia = prs.slide_layouts[6]

    for i, s in enumerate(slides):
        tipo = s.get('tipo', 'contenido')
        slide = prs.slides.add_slide(vacia)
        fondo = slide.background.fill
        fondo.solid()
        fondo.fore_color.rgb = pptx_color(BG)
        # La barra de acento arriba y el número abajo a la derecha: la marca de cada diapositiva.
        barra = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, Inches(0.09))
        barra.fill.solid()
        barra.fill.fore_color.rgb = pptx_color(ACENTO)
        barra.line.fill.background()
        num = slide.shapes.add_textbox(Inches(ANCHO - 1.1), Inches(ALTO - 0.55), Inches(0.8), Inches(0.4))
        pn = num.text_frame.paragraphs[0]
        pn.text = str(i + 1)
        pn.font.size, pn.font.color.rgb = Pt(12), pptx_color(MUTED)
        pn.alignment = PP_ALIGN.RIGHT

        if tipo == 'portada':
            img = s.get('imagen') or datos.get('portada_imagen')
            tiene_img = bool(img) and os.path.exists(img)
            # La imagen ocupa la derecha (x=9.5″): el título se queda a la izquierda para no pisarla.
            caja = slide.shapes.add_textbox(Inches(0.9), Inches(2.4), Inches(8.4 if tiene_img else 11.5), Inches(2.6))
            tf = caja.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = str(s.get('titulo') or datos.get('titulo') or P['presentacion'])
            p.font.size, p.font.bold, p.font.color.rgb = Pt(44), True, pptx_color(TEXTO)
            if s.get('subtitulo') or datos.get('subtitulo'):
                p2 = tf.add_paragraph()
                p2.text = str(s.get('subtitulo') or datos.get('subtitulo'))
                p2.font.size, p2.font.color.rgb = Pt(22), pptx_color(MUTED)
            if tiene_img:
                w, h = cuadro_imagen(img, 3.6, 4.6)
                slide.shapes.add_picture(imagen_169(img), Inches(9.5), Inches(1.45), width=Inches(w), height=Inches(h))
        elif tipo == 'seccion':
            barra = slide.shapes.add_textbox(Inches(0.9), Inches(2.9), Inches(11.5), Inches(1.4))
            p = barra.text_frame.paragraphs[0]
            p.text = str(s.get('titulo', ''))
            p.font.size, p.font.bold, p.font.color.rgb = Pt(40), True, pptx_color(ACENTO)
        elif tipo == 'cierre':
            caja = slide.shapes.add_textbox(Inches(0.9), Inches(2.8), Inches(11.5), Inches(2))
            tf = caja.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = str(s.get('titulo') or P['gracias'])
            p.font.size, p.font.bold, p.font.color.rgb = Pt(36), True, pptx_color(TEXTO)
            if s.get('subtitulo'):
                p2 = tf.add_paragraph()
                p2.text = str(s['subtitulo'])
                p2.font.size, p2.font.color.rgb = Pt(20), pptx_color(MUTED)
        else:  # contenido
            caja = slide.shapes.add_textbox(Inches(0.8), Inches(0.45), Inches(11.7), Inches(1.1))
            tf_t = caja.text_frame
            tf_t.word_wrap = True
            p = tf_t.paragraphs[0]
            p.text = str(s.get('titulo', ''))
            p.font.size, p.font.bold, p.font.color.rgb = Pt(30), True, pptx_color(TEXTO)
            if s.get('subtitulo'):
                p2 = tf_t.add_paragraph()
                p2.text = str(s['subtitulo'])
                p2.font.size, p2.font.color.rgb = Pt(15), pptx_color(MUTED)
            puntos = s.get('puntos') or []
            img = s.get('imagen')
            tiene_img = bool(img) and os.path.exists(img)
            if tiene_img:
                caja2 = slide.shapes.add_textbox(Inches(0.9), Inches(1.75), Inches(6.3), Inches(5.1))
            elif puntos:
                caja2 = slide.shapes.add_textbox(Inches(0.9), Inches(1.7), Inches(11.5), Inches(5.2))
            if puntos or tiene_img:
                tf2 = caja2.text_frame
                tf2.word_wrap = True
                for j, punto in enumerate(puntos):
                    par = tf2.paragraphs[0] if j == 0 else tf2.add_paragraph()
                    par.text = f'•  {punto}'
                    par.font.size, par.font.color.rgb, par.space_after = Pt(18), pptx_color(TEXTO), Pt(10)
            if tiene_img:
                # La imagen manda en la mitad derecha: es lo que se proyecta.
                w, h = cuadro_imagen(img, 5.0, 5.0)
                slide.shapes.add_picture(imagen_169(img), Inches(7.6), Inches(1.7), width=Inches(w), height=Inches(h))
        if s.get('notas'):
            slide.notes_slide.notes_text_frame.text = str(s['notas'])

    if P['documento']:
        idioma_pptx(prs, P['documento'])
    prs.save('presentacion.pptx')


def idioma_pptx(prs, idioma):
    """Cada texto de las diapositivas y de sus notas dice su idioma, y el archivo también: es lo que usa el corrector."""
    prs.core_properties.language = idioma
    for slide in prs.slides:
        formas = [*slide.shapes, *(slide.notes_slide.shapes if slide.has_notes_slide else [])]
        for forma in formas:
            if forma.has_text_frame:
                for parrafo in forma.text_frame.paragraphs:
                    for trozo in parrafo.runs:
                        trozo._r.get_or_add_rPr().set('lang', idioma)


# ---------- presentacion.pdf ----------

MM = 25.4  # una pulgada en mm: el PDF usa las mismas posiciones que el pptx, pasadas a milímetros


def a_pdf(datos, slides):
    # 16:9 apaisado: 338 × 190 mm (proporción 16:9 como la diapositiva).
    pdf = FPDF(unit='mm', format=(338, 190))
    pdf.set_auto_page_break(False)
    pdf.set_margins(0, 0, 0)
    if P['documento']:
        pdf.set_lang(P['documento'])

    for i, s in enumerate(slides):
        pdf.add_page()
        tipo = s.get('tipo', 'contenido')
        pdf.set_fill_color(*BG)
        pdf.rect(0, 0, 338, 190, 'F')
        pdf.set_fill_color(*ACENTO)
        pdf.rect(0, 0, 338, 0.09 * MM, 'F')
        # El número de la diapositiva, abajo a la derecha, en la misma caja que el pptx.
        pdf.set_xy((ANCHO - 1.1) * MM, (ALTO - 0.55) * MM)
        pdf.set_font('helvetica', '', 12)
        pdf.set_text_color(*MUTED)
        pdf.cell(0.8 * MM, 0.4 * MM, str(i + 1), align='R')

        if tipo == 'portada':
            img = s.get('imagen') or datos.get('portada_imagen')
            tiene_img = bool(img) and os.path.exists(img) and img.lower().endswith(('.png', '.jpg', '.jpeg'))
            pdf.set_xy(0.9 * MM, 2.4 * MM)
            pdf.set_font('helvetica', 'B', 44)
            pdf.set_text_color(*TEXTO)
            pdf.multi_cell((8.4 if tiene_img else 11.5) * MM, 15, limpio(s.get('titulo') or datos.get('titulo') or P['presentacion']))
            if s.get('subtitulo') or datos.get('subtitulo'):
                pdf.set_x(0.9 * MM)
                pdf.set_font('helvetica', '', 22)
                pdf.set_text_color(*MUTED)
                pdf.multi_cell(11.5 * MM, 8, limpio(s.get('subtitulo') or datos.get('subtitulo')))
            if tiene_img:
                w, h = cuadro_imagen(img, 3.6 * MM, 4.6 * MM)
                pdf.image(imagen_169(img), x=9.5 * MM, y=1.45 * MM, w=w, h=h)
        elif tipo == 'seccion':
            pdf.set_xy(0.9 * MM, 2.9 * MM)
            pdf.set_font('helvetica', 'B', 40)
            pdf.set_text_color(*ACENTO)
            pdf.multi_cell(11.5 * MM, 14, limpio(s.get('titulo', '')))
        elif tipo == 'cierre':
            pdf.set_xy(0.9 * MM, 2.8 * MM)
            pdf.set_font('helvetica', 'B', 36)
            pdf.set_text_color(*TEXTO)
            pdf.multi_cell(11.5 * MM, 12, limpio(s.get('titulo') or P['gracias']))
            if s.get('subtitulo'):
                pdf.set_x(0.9 * MM)
                pdf.set_font('helvetica', '', 20)
                pdf.set_text_color(*MUTED)
                pdf.multi_cell(11.5 * MM, 7, limpio(s['subtitulo']))
        else:
            pdf.set_xy(0.8 * MM, 0.45 * MM)
            pdf.set_font('helvetica', 'B', 30)
            pdf.set_text_color(*TEXTO)
            pdf.multi_cell(11.7 * MM, 10, limpio(s.get('titulo', '')))
            if s.get('subtitulo'):
                pdf.set_x(0.8 * MM)
                pdf.set_font('helvetica', '', 15)
                pdf.set_text_color(*MUTED)
                pdf.multi_cell(11.7 * MM, 6, limpio(s['subtitulo']))
            tiene_img = bool(s.get('imagen')) and os.path.exists(s['imagen']) and s['imagen'].lower().endswith(('.png', '.jpg', '.jpeg'))
            # Los puntos a la izquierda (6.3″ si hay imagen, 11.5″ si no), desde la misma altura del pptx.
            tx, tw = (0.9, 6.3) if tiene_img else (0.9, 11.5)
            ty = 1.75 if tiene_img else 1.7
            pdf.set_xy(tx * MM, ty * MM)
            pdf.set_font('helvetica', '', 18)
            pdf.set_text_color(*TEXTO)
            for punto in s.get('puntos') or []:
                pdf.set_x(tx * MM)
                pdf.multi_cell(tw * MM, 6.5, limpio(f'•  {punto}'))
                pdf.ln(3.5)
            if tiene_img:
                # La imagen manda en la mitad derecha, en la misma caja que el pptx (x=7.6″, hasta 5×5″).
                w, h = cuadro_imagen(s['imagen'], 5.0 * MM, 5.0 * MM)
                pdf.image(imagen_169(s['imagen']), x=7.6 * MM, y=1.7 * MM, w=w, h=h)
    pdf.output('presentacion.pdf')


def imagen_data_uri(ruta):
    """La imagen como data URI JPEG (máx. 1280 px de ancho): la vista previa es un solo HTML que se abre en cualquier
    lado, también fuera de Hermit, sin depender de rutas ni del servidor."""
    try:
        img = Image.open(ruta).convert('RGB')
        if img.width > 1280:
            img = img.resize((1280, round(img.height * 1280 / img.width)), Image.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, 'JPEG', quality=82)
        return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')
    except Exception:
        return ''


# ---------- vista-previa.html ----------

def css_rgb(rgb):
    return '#%02x%02x%02x' % rgb


def vista_previa(datos, slides):
    # Las posiciones son las mismas del pptx, en % de la diapositiva 13.333″×7.5″ (1″ = 7.5% del alto, 7.5% del ancho).
    partes = [f'''<!doctype html><html lang="{P["lang"]}"><head><meta charset="utf-8"><title>{esc(datos.get("titulo", P["presentacion"]))}</title>
<style>
body{{margin:0;background:{css_rgb(BG)};color:{css_rgb(TEXTO)};font-family:system-ui,sans-serif;padding:28px 20px;display:flex;flex-direction:column;gap:22px;align-items:center}}
.slide{{width:min(1040px,100%);aspect-ratio:16/9;background:{css_rgb(PANEL)};border:1px solid {css_rgb(LINEA)};border-radius:14px;position:relative;overflow:hidden;box-sizing:border-box}}
.slide::before{{content:"";position:absolute;top:0;left:0;right:0;height:1.2%;background:{css_rgb(ACENTO)}}}
.num{{position:absolute;top:92.5%;right:2.2%;font-size:12px;color:{css_rgb(MUTED)}}}
.caja{{position:absolute}}
.titulo{{font-weight:700;line-height:1.25;margin:0}}
.sub{{color:{css_rgb(MUTED)}}}
ul{{margin:0;padding-left:1.15em;line-height:1.5}}
li{{margin-bottom:.4em}}
img{{position:absolute;object-fit:contain}}
/* contenido: título arriba a la izquierda; texto a la izquierda y/o imagen a la derecha */
.cont-tit{{left:6%;top:6%;width:87.75%}}
.cont-tit .titulo{{font-size:clamp(20px,3.1vw,33px)}}
.cont-tit .sub{{font-size:clamp(13px,1.5vw,16px);margin-top:.3em}}
.cont-txt{{top:23.3%;bottom:4%;overflow:hidden}}
.cont-txt.con-img{{left:6.75%;width:47.25%}}
.cont-txt.sin-img{{left:6.75%;top:22.7%;width:86.25%}}
.cont-txt ul{{font-size:clamp(14px,1.8vw,19px)}}
.cont-img{{left:57%;top:22.7%;max-width:37.5%;max-height:66.7%}}
/* portada: título a la izquierda, imagen a la derecha (nunca encima) */
.port-tit{{left:6.75%;top:32%;width:63%}}
.port-tit.ancho{{width:86.25%}}
.port-tit .titulo{{font-size:clamp(26px,4.6vw,48px)}}
.port-tit .sub{{font-size:clamp(15px,2.1vw,23px);margin-top:.4em}}
.port-img{{left:71.25%;top:19.3%;max-width:27%;max-height:61.3%}}
/* sección y cierre: a la izquierda como en el pptx */
.sec{{left:6.75%;top:38.7%;width:86.25%}}
.sec .titulo{{color:{css_rgb(ACENTO)};font-size:clamp(24px,4.2vw,43px)}}
.cie{{left:6.75%;top:37.3%;width:86.25%}}
.cie .titulo{{font-size:clamp(22px,3.7vw,39px)}}
.cie .sub{{font-size:clamp(14px,1.9vw,22px);margin-top:.5em}}
</style></head><body>''']
    for i, s in enumerate(slides, 1):
        tipo = s.get('tipo', 'contenido')
        uri = ''
        if s.get('imagen') and os.path.exists(s['imagen']):
            uri = imagen_data_uri(imagen_169(s['imagen']))
        img = f'<img class="{tipo == "portada" and "port-img" or "cont-img"}" src="{uri}" alt="">' if uri else ''
        num = f'<div class="num">{i}</div>'
        if tipo == 'portada':
            titulo = esc(s.get('titulo') or datos.get('titulo', ''))
            sub = esc(s.get('subtitulo') or datos.get('subtitulo') or '')
            clase = 'port-tit' if uri else 'port-tit ancho'
            partes.append(f'<div class="slide"><div class="caja {clase}"><h2 class="titulo">{titulo}</h2>' + (f'<div class="sub">{sub}</div>' if sub else '') + '</div>' + num + img + '</div>')
        elif tipo == 'seccion':
            partes.append(f'<div class="slide"><div class="caja sec"><h2 class="titulo">{esc(s.get("titulo", ""))}</h2></div>' + num + '</div>')
        elif tipo == 'cierre':
            titulo = esc(s.get('titulo') or P['gracias'])
            sub = esc(s.get('subtitulo') or '')
            partes.append(f'<div class="slide"><div class="caja cie"><h2 class="titulo">{titulo}</h2>' + (f'<div class="sub">{sub}</div>' if sub else '') + '</div>' + num + '</div>')
        else:
            titulo = esc(s.get('titulo', ''))
            sub = esc(s['subtitulo']) if s.get('subtitulo') else ''
            puntos = ''.join(f'<li>{esc(p)}</li>' for p in (s.get('puntos') or []))
            clase = 'cont-txt con-img' if uri else 'cont-txt sin-img'
            partes.append(
                f'<div class="slide">'
                f'<div class="caja cont-tit"><h2 class="titulo">{titulo}</h2>' + (f'<div class="sub">{sub}</div>' if sub else '') + '</div>'
                f'<div class="caja {clase}"><ul>{puntos}</ul></div>' + num + img + '</div>'
            )
    partes.append('</body></html>')
    with open('vista-previa.html', 'w', encoding='utf-8') as f:
        f.write(''.join(partes))


# ---------- main ----------

def main():
    if not os.path.exists('presentacion.json'):
        sys.exit('No hay presentacion.json en esta carpeta.')
    datos = leer_json()
    slides = datos['slides']
    os.chdir(os.path.dirname(os.path.abspath('presentacion.json')))
    aplicar_idioma(datos)
    aplicar_paleta(datos)

    port = portada(datos, slides)
    a_pptx(datos, slides)
    a_pdf(datos, slides)
    vista_previa(datos, slides)

    # Un '?' entre letras suele ser un acento perdido al escribir el JSON (no hay forma de
    # saber cuál era): se avisa para que se corrija el texto y se exporte de nuevo.
    textos = json.dumps(datos, ensure_ascii=False)
    sospechosos = len(re.findall(r'[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]\?[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]', textos))
    if sospechosos:
        print(f'Ojo: hay {sospechosos} «?» entre letras que parecen acentos perdidos en presentacion.json. '
              'Corrige los acentos y vuelve a correr el exportador.')

    guardar_json('exportado.json', {
        **({'idioma': 'en'} if P is PALABRAS['en'] else {}),
        'titulo': datos.get('titulo', ''),
        'diapositivas': len(slides),
        'pptx': 'presentacion.pptx',
        'pdf': 'presentacion.pdf',
        'portada': port,
        'vista-previa': 'vista-previa.html',
        'acentos_sospechosos': sospechosos or None,
    }, indent=2, salto=False)
    print(f'Listo: {len(slides)} diapositivas -> presentacion.pptx, presentacion.pdf, portada.png, vista-previa.html')


if __name__ == '__main__':
    main()
