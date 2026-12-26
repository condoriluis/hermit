"""hechos.py — los hechos de una historia, con sus fuentes, y la comprobación de que nada sale en pantalla sin ellas.

`fuentes/investigacion.md` lleva un apartado por hecho:

    ## H3 · La quiebra
    - Dato: La empresa se declaró en quiebra el 19 de enero de 2012, con 6,750 millones de dólares en deudas.
    - Cita: «La decisión más difícil de nuestra historia»
    - Estado: probado
    - Fuente: The New York Times, 19 ene 2012 — https://…
    - Fuente: Reuters, 19 ene 2012 — https://…

`Dato`, `Cita` y `Fuente` se repiten las veces que haga falta. `Estado` es `probado` (lo que vale si falta) o `acusación`:
lo que alguien sostiene y nadie ha probado. `Viva: sí`, si habla de una persona viva: entonces `Estado` se escribe siempre.

Las imágenes que ya están en el proyecto van aparte, una por línea, con de quién son y su licencia:

    - Imagen: fuentes/imagenes/fabrica.jpg — Archivo Nacional, dominio público, https://…

Un momento dice de dónde sale lo suyo con `hecho` (`"H3"` o `["H3", "H5"]`), y `sin_respaldo` comprueba que cada
número, cada mes y cada cita de sus textos esté en esos hechos. Solo lee texto: no entra a las páginas.
"""
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

BASE = Path(__file__).resolve().parents[2] / "video-base" / "scripts"
sys.path.append(str(BASE))  # al final: esto lo importa hacer.py
from momentos import palabras_de  # noqa: E402

ESTADOS = {"probado": "probado", "acusacion": "acusación"}
MESES = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
MESES_ENTEROS = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
                 "noviembre", "diciembre", "setiembre")
UNIDADES = {"mil": "mil", "miles": "mil", "millon": "millon", "millones": "millon", "billon": "billon", "billones": "billon",
            "%": "%", "porciento": "%"}
SE_LEE = {"": "", "mil": " mil", "millon": " millones", "billon": " billones", "%": " %"}
# Las palabras con que se cuenta una acusación: una tiene que estar en lo que se dice cuando sale.
ATRIBUYE = ("acusa", "acuso", "acusan", "acusaron", "acusado", "acusada", "acusados", "acusadas", "acusacion", "acusaciones",
            "presunto", "presunta", "presuntos", "presuntas", "presuntamente", "supuesto", "supuesta", "supuestamente",
            "segun", "denuncia", "denuncias", "denuncio", "denunciaron", "demanda", "demandas", "demando", "demandaron",
            "fiscalia", "fiscal", "imputado", "imputada", "imputo", "imputaron", "investigado", "investigada", "investiga",
            "alega", "alego", "alegan", "alegaron", "sospecha", "sospechas", "sospechan")
_NUMERO = re.compile(r"\d+(?:[.,\u00a0\u202f ]\d+)*")
_CITA = re.compile(r"«([^»]+)»|“([^”]+)”|\"([^\"]+)\"")


def _valor(crudo: str) -> str:
    """El número sin su manera de escribirlo: 3,500 es 3.500 y 3 500; 1,234.50 y 1.234,50 son 1234.5."""
    s = re.sub(r"[\u00a0\u202f ]", " ", crudo)
    if re.fullmatch(r"\d{1,3}(?:([.,' ])\d{3})(?:\1\d{3})*", s):
        return str(int(re.sub(r"\D", "", s)))
    s = s.replace(" ", "")
    corte = max(s.rfind("."), s.rfind(","))
    if corte < 0:
        return str(int(s))
    entero, decimal = re.sub(r"\D", "", s[:corte]), s[corte + 1:].rstrip("0")
    return str(int(entero or 0)) + (f".{decimal}" if decimal else "")


def numeros(texto: str) -> list[tuple[str, str, str]]:
    """Los números de un texto: (como se lee, su valor, su unidad: «mil», «millon», «billon», «%» o nada)."""
    fuera = []
    for m in _NUMERO.finditer(texto):
        crudo = m.group(0)
        # Un espacio solo une los miles: «en 1998 300 personas» son dos números.
        trozos = [crudo] if re.fullmatch(r"\d{1,3}(?:[\u00a0\u202f ]\d{3})+", crudo) else re.split(r"[\u00a0\u202f ]", crudo)
        resto = texto[m.end():].lstrip()
        sigue = "%" if resto.startswith("%") else (palabras_de(resto[:24]) or [""])[0]
        if palabras_de(resto[:24])[:2] == ["por", "ciento"]:
            sigue = "%"
        for k, t in enumerate(trozos):
            fuera.append((t, _valor(t), UNIDADES.get(sigue, "") if k == len(trozos) - 1 else ""))
    return fuera


def meses(texto: str) -> set[str]:
    """Los meses que nombra una fecha («19 ene 2012», «enero de 2012»), por sus tres primeras letras."""
    ps = palabras_de(texto)
    return {p[:3].replace("set", "sep") for k, p in enumerate(ps)
            if p in MESES_ENTEROS or (p in MESES and any(q.isdigit() for q in ps[max(0, k - 1):k + 2]))}


def citas(texto: str) -> list[str]:
    return [next(g for g in m.groups() if g) for m in _CITA.finditer(texto)]


def contiene(largo: str, corto: str) -> bool:
    """Si `corto` está, palabra por palabra y seguido, en `largo`. Un corte («…», «[…]») parte la cita en trozos, en orden."""
    donde, desde = palabras_de(largo), 0
    trozos = [palabras_de(t) for t in re.split(r"\[?(?:…|\.\.\.)\]?", corto)]
    if not any(trozos):
        return False
    for t in filter(None, trozos):
        i = next((i for i in range(desde, len(donde) - len(t) + 1) if donde[i:i + len(t)] == t), -1)
        if i < 0:
            return False
        desde = i + len(t)
    return True


class Hecho:
    def __init__(self, id_: str, titulo: str):
        self.id, self.titulo = id_, titulo
        self.datos: list[str] = []
        self.citas: list[str] = []
        self.fuentes: list[str] = []
        self.estado: str | None = None
        self.viva = False

    @property
    def acusacion(self) -> bool:
        return self.estado == "acusación"

    @property
    def texto(self) -> str:
        """Todo lo que respalda un número: los datos y las citas. El nombre y la fecha de una fuente, aparte (`medios`)."""
        return " · ".join([*self.datos, *self.citas])

    @property
    def medios(self) -> str:
        return " · ".join(self.fuentes)

    def distintas(self) -> int:
        """Cuántas fuentes distintas tiene: dos páginas del mismo sitio son una."""
        return len({_sitio(f) for f in self.fuentes})

    def nombre_de_fuente(self) -> str:
        """La primera fuente, para ponerla en pantalla: lo que va antes de su URL, sin la fecha."""
        if not self.fuentes:
            return ""
        return re.split(r"\s+[—–-]\s+|\s*https?://|,\s", self.fuentes[0])[0].strip()


def _sitio(fuente: str) -> str:
    m = re.search(r"https?://\S+", fuente)
    if not m:
        return " ".join(palabras_de(fuente))
    return re.sub(r"^(www|m|es|en)\.", "", urlparse(m.group(0)).netloc.lower())


def leer_hechos(texto: str) -> tuple[dict[str, Hecho], list[str]]:
    """Los hechos de investigacion.md por su id, y lo que falla de su forma."""
    hechos: dict[str, Hecho] = {}
    errores: list[str] = []
    actual: Hecho | None = None
    for linea in texto.splitlines():
        if m := re.match(r"#{2,4}\s+(H\d+)\b[\s·.:—-]*(.*)$", linea.strip()):
            if m[1] in hechos:
                errores.append(f"{m[1]} está dos veces")
            actual = hechos[m[1]] = Hecho(m[1], m[2].strip())
            continue
        if re.match(r"#{1,4}\s", linea):
            actual = None
        m = re.match(r"\s*[-*]\s*(Dato|Cita|Estado|Fuente|Viva)\s*:\s*(.*)$", linea, re.I)
        if not m or actual is None:
            continue
        clave, valor = m[1].lower(), m[2].strip()
        if not valor:
            errores.append(f"{actual.id}: `{m[1]}` vacío")
        elif clave == "dato":
            actual.datos.append(valor)
        elif clave == "cita":
            actual.citas.append(valor.strip("«»\"“” "))
        elif clave == "fuente":
            actual.fuentes.append(valor)
        elif clave == "viva":
            actual.viva = palabras_de(valor)[:1] == ["si"]
        else:
            estado = ESTADOS.get(" ".join(palabras_de(valor)))
            if not estado:
                errores.append(f"{actual.id}: `Estado` es probado o acusación, no «{valor}»")
            actual.estado = estado
    if not hechos:
        errores.append("no tiene hechos: un apartado `## H1 · <qué>` por cada uno, con su `- Dato:` y sus `- Fuente:`")
    for h in hechos.values():
        if not h.datos and not h.citas:
            errores.append(f"{h.id}: sin `- Dato:` ni `- Cita:`")
        if not h.fuentes:
            errores.append(f"{h.id}: sin `- Fuente:`")
        if h.viva and h.estado is None:
            errores.append(f"{h.id}: habla de una persona viva: escribe su `- Estado:` (probado o acusación)")
    return hechos, errores


def leer_imagenes(texto: str) -> dict[str, str]:
    """De dónde salió cada imagen o clip que está en el proyecto: `- Imagen: <ruta> — <quién la guarda y su licencia>`."""
    fuera = {}
    for linea in texto.splitlines():
        if m := re.match(r"\s*[-*]\s*Imagen\s*:\s*(\S+)\s+[—–-]\s+(.+)$", linea, re.I):
            fuera[m[1].strip("`").replace("\\", "/")] = m[2].strip()
    return fuera


def sin_respaldo(texto: str, respaldo: str, citado: str | None = None) -> list[str]:
    """Lo de `texto` que no está en `respaldo`: cada número con su unidad, cada mes y cada cita entre comillas (que va en
    `citado`, palabra por palabra)."""
    hay = {(v, u) for _, v, u in numeros(respaldo)}
    sueltos = {v for v, _ in hay}
    faltan = []
    for crudo, valor, unidad in numeros(texto):
        if (valor, unidad) not in hay if unidad else valor not in sueltos:
            faltan.append(f"«{crudo}{SE_LEE[unidad]}»")
    faltan += [f"«{m}» (el mes)" for m in sorted(meses(texto) - meses(respaldo))]
    faltan += [f"la cita «{c[:60]}»" for c in citas(texto) if not contiene(citado if citado is not None else respaldo, c)]
    return faltan
