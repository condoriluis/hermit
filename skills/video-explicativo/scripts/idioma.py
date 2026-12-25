"""
El idioma del video: `idioma` de momentos.json, `es-419` o `en` (sin él, español). La plantilla lee lo mismo en
src/idioma.ts; qué cambia al escribir uno en inglés, en INGLES.md.

`en_espanol` revisa un video en inglés antes de pagar la voz: las palabras fijas en español que se cuelan (las que la
plantilla escribía sola y las de las cifras, las fechas y el cierre) y las cifras escritas a la española. Solo palabras o
frases enteras y conocidas: no adivina el idioma de un texto, y un nombre propio en español pasa.
"""

import json
import re
import sys
import unicodedata
from pathlib import Path

IDIOMAS = ("es-419", "en")


def idioma_de(m: dict) -> str:
    """El de estos momentos.json; con uno que no hay, para y dice qué escribir."""
    pedido = m.get("idioma", "es-419")
    if pedido not in IDIOMAS:
        sys.exit(f"✗ momentos.json: `idioma` es {json.dumps(pedido, ensure_ascii=False)}: escribe \"en\" (inglés) o \"es-419\" "
                 "(español), o quítalo: sin él va en español.")
    return pedido


def en_ingles(raiz: Path) -> bool:
    """Si el proyecto va en inglés. Sin momentos.json todavía, español."""
    archivo = raiz / "momentos.json"
    return archivo.exists() and idioma_de(json.loads(archivo.read_text(encoding="utf-8"))) == "en"


# Cada palabra o frase fija, sin acentos y en minúsculas, y lo que va en su lugar. Primero las largas.
FIJAS = [(re.compile(rf"(?<!\w)(?:{patron})(?!\w)"), en) for patron, en in (
    (r"\d[\d.,]* mil millones", "billion"),
    (r"\d[\d.,]* millon(?:es)?", "million"),
    # Solo al final: «5 mil thick» es un grosor en inglés.
    (r"\d[\d.,]* mil(?=\W*$)", "thousand» o «K"),
    (r"por ciento", "percent"),
    (r"dolares", "dollars"),
    (r"canal de telegram", "Telegram channel"),
    (r"canal de whatsapp", "WhatsApp channel"),
    (r"en (?:instagram|tiktok|youtube)", "on Instagram», «on TikTok» o «on YouTube"),
    (r"en mi perfil", "on my profile"),
    (r"suscribirme|suscribete", "subscribe"),
    (r"sigueme", "follow me"),
    (r"unirme|unete", "join"),
    (r"te uniste", "joined"),
    (r"mandaselo", "send this to"),
    (r"fuente(?=:)", "Source"),
)]
# Los botones de una palabra, solo si son todo el texto de un campo, nunca en el guion: «Sal's Listo Tacos» es un nombre.
BOTONES = {"suscrito": "subscribed", "seguir": "follow", "siguiendo": "following", "entrar": "visit", "listo": "done"}
MESES = {"enero": "January", "febrero": "February", "marzo": "March", "abril": "April", "mayo": "May", "junio": "June",
         "julio": "July", "agosto": "August", "septiembre": "September", "octubre": "October", "noviembre": "November",
         "diciembre": "December"}
DIAS = {"lunes": "Monday", "martes": "Tuesday", "miercoles": "Wednesday", "jueves": "Thursday", "viernes": "Friday",
        "sabado": "Saturday", "domingo": "Sunday"}
# Un mes, solo en una fecha: con su año, o «5 de julio» como único texto. «Avenida 9 de Julio» y «mayo» son otra cosa.
FECHA = re.compile(rf"(?<!\w)(?:(\d{{1,2}}) de )?({'|'.join(MESES)})(?: del?)? (\d{{4}})(?!\w)|^(\d{{1,2}}) de ({'|'.join(MESES)})$")
# Lo que en momentos.json no se lee en pantalla: ids, archivos, colores y las palabras de la voz (esas son del guion).
NO_SE_LEE = {"tipo", "icono", "iconos", "logo", "logos", "src", "color", "nombre", "no", "subraya", "rol", "pantalla"}


def plano(s: str) -> str:
    """En minúsculas y sin acentos, para comparar."""
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


def _de_texto(texto: str) -> list[tuple[str, str]]:
    """Lo que trae en español un texto: (lo que dice, lo que va en su lugar)."""
    malas, resto = [], plano(texto)
    for patron, en in FIJAS:
        for hallado in patron.findall(resto):
            malas.append((hallado, en))
        # «3 mil millones» ya se dijo: que no salga otra vez como «3 mil».
        resto = patron.sub(" ", resto)
    for m in FECHA.finditer(plano(texto).strip()):
        dia, mes, anio = m[1] or m[4], m[2] or m[5], m[3]
        malas.append((m[0], MESES[mes] + (f" {dia}" if dia else "") + (f"{',' if dia else ''} {anio}" if anio else "")))
    solo = re.sub(r"^\W+|\W+$", "", plano(texto))
    if va := DIAS.get(solo) or BOTONES.get(solo):
        malas.append((solo, va))
    for m in re.finditer(r"(\d[\d.,]*)\s+%", texto):
        malas.append((m[0], f"{m[1]}%"))
    for m in re.finditer(r"(?<![\w,.])(\d[\d.,]*)\s*€", texto):
        malas.append((m[0], f"€{m[1]}"))
    if signos := "".join(dict.fromkeys(re.findall("[«»¿¡]", texto))):
        malas.append((signos, "comillas “ ”, y ? y ! solo al final"))
    return malas


def _de_cifra(valor: str) -> list[tuple[str, str]]:
    """Una cifra de tarjeta con la coma decimal o los miles separados por puntos o espacios («3,5», «1.234.567», «31 155»)."""
    if m := re.search(r"(?<![\d.,])\d+,\d{1,2}(?![\d,])", valor):
        return [(m[0], m[0].replace(",", "."))]
    if m := re.search(r"(?<![\d.,])\d{1,3}(?:(?:\.\d{3})+,\d+|(?:\.\d{3}){2,}|(?: \d{3})+)(?!\d)", valor):
        entero, _, decimal = m[0].partition(",")
        return [(m[0], re.sub(r"[ .]", ",", entero) + (f".{decimal}" if decimal else ""))]
    return []


def _textos(x, donde: str) -> list[tuple[str, str]]:
    """Cada texto que se lee en pantalla dentro de `x`: (dónde está, el texto)."""
    if isinstance(x, str):
        return [(donde, x)]
    if isinstance(x, dict):
        return [t for k, v in x.items() if k not in NO_SE_LEE for t in _textos(v, f"{donde}.{k}")]
    if isinstance(x, list):
        return [t for i, v in enumerate(x) for t in _textos(v, f"{donde}[{i}]")]
    return []


def en_espanol(m: dict, guion: str) -> list[str]:
    """Las palabras fijas y las cifras en español de un video en inglés, con su lugar y lo que va ahí."""
    textos = [("guion.md", guion)]
    for clave in ("titular", "portada_titulo", "contador"):
        textos += _textos(m.get(clave), clave)
    for id_, c in (m.get("cosas") or {}).items():
        textos += _textos(c.get("props"), f"cosas.{id_}.props")
    for k, mo in enumerate(m.get("momentos") or []):
        textos += _textos(mo.get("tarjeta"), f"momentos[{k}].tarjeta")
    errores = []
    for donde, texto in textos:
        malas = _de_texto(texto) + (_de_cifra(texto) if donde.endswith(".valor") else [])
        errores += [f"{donde}: «{dice}» está en español y el video va en inglés: escribe «{va}»" for dice, va in malas]
    return errores
