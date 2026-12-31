"""
El idioma del short: `idioma` de src/ficha.ts, `es-419` o `en` (sin él, español). La plantilla lee lo mismo en
src/idioma.ts; qué cambia al escribir uno en inglés, en INGLES.md de la skill.

    python -B -X utf8 scripts/idioma.py      (desde la raíz del proyecto)

Revisa un short en inglés antes de pagar la voz: que no lleve palabras fijas ni cifras escritas en español en guion.md,
en los subtítulos (src/palabras.ts) ni en los carteles del mundo (`lineas` de un `Cartel` y `fillText`). Solo palabras o
frases enteras y conocidas: no adivina el idioma de un texto, y un nombre propio en español pasa. También lo corren
`npm run revisar` y declarar.py. En español no mira nada.
"""

import json
import re
import sys
import unicodedata
from pathlib import Path

IDIOMAS = ("es-419", "en")
CADENA = r'"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'|`(?:\\.|[^`\\])*`'
COMENTARIO = re.compile(rf"({CADENA})|/\*.*?\*/|//[^\n]*", re.S)


def codigo(archivo: Path) -> str:
    """Un archivo de TypeScript sin sus comentarios, con los mismos renglones."""
    return COMENTARIO.sub(lambda m: m[1] or "\n" * m[0].count("\n"), archivo.read_text(encoding="utf-8"))


def idioma_de(raiz: Path) -> str:
    """El de la ficha; con uno que no hay o que no se puede leer, para y dice qué escribir. Sin ficha todavía, español."""
    ficha = raiz / "src" / "ficha.ts"
    # `idioma: "en"`, con cualquier comillas; también lo que no se sabe leer aquí: `idioma,`, `["idioma"]: …`, `.idioma = …`.
    m = re.search(rf"\bidioma[\"'`]?\]?\s*[:=]\s*({CADENA}|[^\s,}}]+)|[{{,]\s*idioma\s*[,}}]", codigo(ficha)) if ficha.exists() else None
    if not m or m[1] == "undefined":
        return "es-419"
    if not m[1] or m[1][0] not in "\"'`" or m[1][1:-1] not in IDIOMAS:
        sys.exit(f"✗ src/ficha.ts: `idioma` es {m[1] or 'una variable'}: escribe \"en\" (inglés) o \"es-419\" (español), o quítalo: sin él va "
                 "en español.")
    return m[1][1:-1]


def en_ingles(raiz: Path) -> bool:
    return idioma_de(raiz) == "en"


# Cada palabra o frase fija, sin acentos y en minúsculas, y lo que va en su lugar. Primero las largas.
FIJAS = [(re.compile(rf"(?<!\w)(?:{patron})(?!\w)"), en) for patron, en in (
    (r"\d[\d.,]* mil millones", "billion"),
    (r"\d[\d.,]* millon(?:es)?", "million"),
    # Solo al final: «5 mil thick» es un grosor en inglés.
    (r"\d[\d.,]* mil(?=\W*$)", "thousand» o «K"),
    (r"por ciento", "percent"),
    (r"dolares", "dollars"),
    (r"jeringuilla desechable", "disposable syringe"),
    (r"suscribete", "subscribe"),
    (r"sigueme", "follow me"),
    (r"unete", "join"),
    (r"mandaselo", "send this to"),
)]
# De una palabra, solo si es todo el texto de un cartel, nunca en el guion: ahí puede ser un nombre.
SOLAS = {"patente": "patent"}
MESES = {"enero": "January", "febrero": "February", "marzo": "March", "abril": "April", "mayo": "May", "junio": "June",
         "julio": "July", "agosto": "August", "septiembre": "September", "octubre": "October", "noviembre": "November",
         "diciembre": "December"}
DIAS = {"lunes": "Monday", "martes": "Tuesday", "miercoles": "Wednesday", "jueves": "Thursday", "viernes": "Friday",
        "sabado": "Saturday", "domingo": "Sunday"}
# Un mes, solo en una fecha: con su año, o «5 de julio» como único texto. «Avenida 9 de Julio» y «mayo» son otra cosa.
FECHA = re.compile(rf"(?<!\w)(?:(\d{{1,2}}) de )?({'|'.join(MESES)})(?: del?)? (\d{{4}})(?!\w)|^(\d{{1,2}}) de ({'|'.join(MESES)})$")


def plano(s: str) -> str:
    """En minúsculas y sin acentos, para comparar."""
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


def _de_texto(texto: str) -> list[tuple[str, str]]:
    """Lo que trae en español un texto: (lo que dice, lo que va en su lugar)."""
    malas, resto = [], plano(texto)
    for patron, en in FIJAS:
        malas += [(hallado, en) for hallado in patron.findall(resto)]
        # «3 mil millones» ya se dijo: que no salga otra vez como «3 mil».
        resto = patron.sub(" ", resto)
    for m in FECHA.finditer(plano(texto).strip()):
        dia, mes, anio = m[1] or m[4], m[2] or m[5], m[3]
        malas.append((m[0], MESES[mes] + (f" {dia}" if dia else "") + (f"{',' if dia else ''} {anio}" if anio else "")))
    malas += [(m[0], f"{m[1]}%") for m in re.finditer(r"(\d[\d.,]*)\s+%", texto)]
    malas += [(m[0], f"€{m[1]}") for m in re.finditer(r"(?<![\w,.])(\d[\d.,]*)\s*€", texto)]
    if signos := "".join(dict.fromkeys(re.findall("[«»¿¡]", texto))):
        malas.append((signos, "comillas “ ”, y ? y ! solo al final"))
    return malas


def _de_una(texto: str) -> list[tuple[str, str]]:
    """Un cartel que es una sola palabra fija («PATENTE», «Miércoles»)."""
    solo = re.sub(r"^\W+|\W+$", "", plano(texto))
    return [(solo, va)] if (va := DIAS.get(solo) or SOLAS.get(solo)) else []


def _de_cifra(valor: str) -> list[tuple[str, str]]:
    """Una cifra de cartel con la coma decimal o los miles separados por puntos o espacios («3,5», «1.234.567», «31 155»)."""
    if m := re.search(r"(?<![\d.,])\d+,\d{1,2}(?![\d,])", valor):
        return [(m[0], m[0].replace(",", "."))]
    if m := re.search(r"(?<![\d.,])\d{1,3}(?:(?:\.\d{3})+,\d+|(?:\.\d{3}){2,}|(?: \d{3})+)(?!\d)", valor):
        entero, _, decimal = m[0].partition(",")
        return [(m[0], re.sub(r"[ .]", ",", entero) + (f".{decimal}" if decimal else ""))]
    return []


def _carteles(raiz: Path) -> list[tuple[str, str]]:
    """Cada texto escrito en un cartel del mundo: (archivo y renglón, el texto)."""
    textos = []
    for archivo in sorted((raiz / "src").rglob("*.ts*")):
        ts = codigo(archivo)
        for m in re.finditer(rf"\blineas\s*(?:=\s*\{{|:)\s*\[((?:{CADENA}|[^\]\"'`])*)\]|\bfillText\(\s*({CADENA})", ts):
            for c in re.finditer(CADENA, m[1] or m[2]):
                renglon = ts.count("\n", 0, m.start(1 if m[1] else 2) + c.start()) + 1
                textos.append((f"{archivo.relative_to(raiz).as_posix()}:{renglon}", c[0][1:-1]))
    return textos


def en_espanol(raiz: Path) -> list[str]:
    """Las palabras fijas y las cifras en español de un short en inglés, con su lugar y lo que va ahí."""
    guion, palabras = raiz / "guion.md", raiz / "src" / "palabras.ts"
    # Por párrafos, con el renglón donde empieza cada uno: «por ciento» puede quedar partido en dos renglones.
    dicho = guion.read_text(encoding="utf-8") if guion.exists() else ""
    textos = [(f"guion.md:{dicho.count(chr(10), 0, m.start()) + 1}", " ".join(m[0].split()))
              for m in re.finditer(r"\S.*(?:\n.*\S.*)*", dicho)]
    if palabras.exists():
        textos.append(("src/palabras.ts", " ".join(json.loads(w) for w in re.findall(
            r'\[\s*("(?:\\.|[^"\\])*")\s*,\s*[\d.]', codigo(palabras)))))
    malas = [(donde, mala) for donde, texto in textos for mala in _de_texto(texto)]
    malas += [(donde, mala) for donde, texto in _carteles(raiz) for mala in _de_texto(texto) + _de_una(texto) + _de_cifra(texto)]
    return [f"{donde}: «{dice}» está en español y el video va en inglés: escribe «{va}»" for donde, (dice, va) in malas]


def revisar(raiz: Path) -> str:
    """Para si el short va en inglés y algo suyo sigue en español; devuelve su idioma."""
    idioma = idioma_de(raiz)
    if idioma == "en":
        if not (raiz / "src" / "idioma.ts").exists():
            sys.exit("✗ Este proyecto es de antes del inglés y su plantilla escribe en español: haz otro con nuevo.py.")
        if errores := en_espanol(raiz):
            sys.exit("✗ El short va en inglés:\n  " + "\n  ".join(errores))
    return idioma


if __name__ == "__main__":
    print("✓ sin palabras fijas en español" if revisar(Path.cwd()) == "en" else "✓ el short va en español: no hay nada que mirar")
