"""hechos.py — los hechos de un video, con sus fuentes, y la comprobación de que nada se dice ni sale en pantalla sin ellas.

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

Cada cosa que sale en pantalla dice de dónde sale con `hecho` (`"H3"` o `["H3", "H5"]`). Un estilo da su guion y sus textos,
y recibe todo lo que falla de una vez:

    r = hechos.revisar(PROYECTO, texto_guion(PROYECTO), [
        {"que": "escena 1", "palabra": "En 2012", "textos": ["Quiebra: 6,750 millones"], "hecho": "H3", "pide": 2}])
    errores += r.errores          # r.avisos se dicen y no paran; r.hechos y r.imagenes, lo leído

El `nuevo.py` del estilo llama a `hechos.preparar(destino)`: desde ahí, sin investigación no hay video. En un proyecto de
antes, que no tiene esa marca, lo mismo sale en `avisos`: se abre, se cambia y se dibuja como siempre.

Mira los números escritos con cifras, los meses y las citas entre comillas, en español y en inglés («1,234.5», «$1.5 million»,
«July 4, 2026», «prosecutors said»). Los `Dato` van en el idioma del video: «6.75 billion» y «6,750 millones» no son la misma
manera de escribirlo. Una cifra dicha con palabras («doce mil», «twelve thousand») no la ve: en el guion van con cifras. Solo
lee texto: no entra a las páginas.

Un estilo que guarda sus hechos en un archivo suyo, con más que texto (las coordenadas y las fechas de un mapa), no los
escribe dos veces: `revisar_datos` compara lo mismo contra ese archivo, y ahí sí ve las cifras dichas con palabras.
"""
import json
import re
import sys
from itertools import groupby
from pathlib import Path
from urllib.parse import urlparse

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from bancos import es_local  # noqa: E402
from disco import guardar_json  # noqa: E402
from momentos import anclar, palabras_de, roto  # noqa: E402
from numeros import iguales, numeros_de  # noqa: E402

ARCHIVO = "fuentes/investigacion.md"
# Cuántos fallos nombra el aviso de un proyecto de antes; de los demás dice cuántos son.
DICE = 3
ESTADOS = {"probado": "probado", "acusacion": "acusación"}
MESES = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
MESES_ENTEROS = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
                 "noviembre", "diciembre", "setiembre")
# Los del inglés, por su mes en español. Solo cuentan junto a un número: «may» y «march» son también verbos.
MONTHS = {**{m: MESES[k] for k, m in enumerate(("january", "february", "march", "april", "may", "june", "july", "august",
                                                "september", "october", "november", "december"))},
          "jan": "ene", "apr": "abr", "aug": "ago", "dec": "dic", "sept": "sep"}
UNIDADES = {"mil": "mil", "miles": "mil", "millon": "millon", "millones": "millon", "billon": "billon", "billones": "billon",
            "%": "%", "porciento": "%", "thousand": "mil", "million": "millon", "billion": "billion", "trillion": "trillion",
            "percent": "%"}
SE_LEE = {"": "", "mil": " mil", "millon": " millones", "billon": " billones", "%": " %",
         "billion": " billion", "trillion": " trillion"}
# Las palabras con que se cuenta una acusación: una tiene que estar en lo que se dice cuando sale.
ATRIBUYE = ("acusa", "acuso", "acusan", "acusaron", "acusado", "acusada", "acusados", "acusadas", "acusacion", "acusaciones",
            "presunto", "presunta", "presuntos", "presuntas", "presuntamente", "supuesto", "supuesta", "supuestamente",
            "segun", "denuncia", "denuncias", "denuncio", "denunciaron", "demanda", "demandas", "demando", "demandaron",
            "fiscalia", "fiscal", "imputado", "imputada", "imputo", "imputaron", "investigado", "investigada", "investiga",
            "alega", "alego", "alegan", "alegaron", "sospecha", "sospechas", "sospechan",
            "accuse", "accused", "accuses", "accusing", "accusation", "accusations", "alleged", "allegedly", "allege",
            "alleges", "allegation", "allegations", "according", "prosecutor", "prosecutors", "charged", "indicted",
            "indictment", "lawsuit", "lawsuits", "sued", "suspected", "suspect", "suspects")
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
    """Los números de un texto: (como se lee, su valor, su unidad: la de `UNIDADES`, o nada)."""
    fuera = []
    for m in _NUMERO.finditer(texto):
        crudo = m.group(0)
        # Un espacio solo une los miles: «en 1998 300 personas» son dos números.
        trozos = [crudo] if re.fullmatch(r"\d{1,3}(?:[\u00a0\u202f ]\d{3})+", crudo) else re.split(r"[\u00a0\u202f ]", crudo)
        resto = texto[m.end():].lstrip()
        sigue = "%" if resto.startswith("%") else (palabras_de(resto[:24]) or [""])[0]
        if palabras_de(resto[:24])[:2] in (["por", "ciento"], ["per", "cent"]):
            sigue = "%"
        for k, t in enumerate(trozos):
            fuera.append((t, _valor(t), UNIDADES.get(sigue, "") if k == len(trozos) - 1 else ""))
    return fuera


def meses(texto: str) -> set[str]:
    """Los meses que nombra una fecha («19 ene 2012», «enero de 2012», «January 19, 2012»), por sus tres primeras letras en
    español."""
    ps = palabras_de(texto)
    junto = lambda k: any(re.fullmatch(r"\d+(st|nd|rd|th)?", q) for q in ps[max(0, k - 1):k + 2])
    return {MONTHS.get(p, p[:3].replace("set", "sep")) for k, p in enumerate(ps)
            if p in MESES_ENTEROS or ((p in MESES or p in MONTHS) and junto(k))}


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


# ---------- Lo de un video entero ----------

def _ids(hecho) -> list[str]:
    return [hecho] if isinstance(hecho, str) else [str(i) for i in hecho] if isinstance(hecho, list) else []


def errores_de(item: dict, hechos: dict[str, Hecho], imagenes: dict[str, str] | None = None) -> list[str]:
    """
    Lo que falla de una cosa que sale en pantalla. `item`:

    - `que`: cómo se nombra en el error («escena 3»).
    - `textos`: lo que pone en letras. Cada número, mes y cita entre comillas está en su hecho.
    - `hecho`: `"H3"` o `["H3", "H5"]`.
    - `dicho`: lo que dice la voz mientras se ve. Si su hecho es una acusación, ahí se dice quién acusa.
    - `pide`: cuántas fuentes distintas lleva: 0 (lo que vale si falta: solo pide hecho si hay algo que respaldar), 1 o 2.
    - `fechas`: los de `textos` cuyo número o mes puede venir también de la línea `Fuente` (la fecha de un periódico).
    - `citas`: `{"el `titular`": texto}`, lo que va tal cual en una `Cita`.
    - `nombres`: `{"el medio «X»": "X"}`, lo que tiene que nombrar el hecho o su fuente; una lista, cada trozo donde esté.
    - `serie`: los puntos `[etiqueta, valor]` de una gráfica.
    - `imagen`: un archivo del proyecto, o varios: la investigación dice de quién es cada uno (con `imagenes`).
    """
    que, errores, faltan = item.get("que", "en pantalla"), [], []
    suyos = [hechos[i] for i in _ids(item.get("hecho")) if i in hechos]
    raros = [i for i in _ids(item.get("hecho")) if i not in hechos]
    errores += [f"{que}: `hecho` «{i}» no está en {ARCHIVO}" for i in raros]
    pide, fechas = item.get("pide", 0), item.get("fechas") or ()
    respaldo = " · ".join(h.texto for h in suyos)
    citado = " · ".join(c for h in suyos for c in h.citas)
    con_medios = respaldo + " · " + " · ".join(h.medios for h in suyos)
    for x in filter(None, item.get("textos") or []):
        faltan += sin_respaldo(x, con_medios if x in fechas else respaldo, citado)
    hay = {v for _, v, _ in numeros(respaldo)}
    for etiqueta, valor in item.get("serie") or []:
        for crudo, v, _ in [*numeros(str(etiqueta)), *numeros(f"{valor:g}" if valor < 1e6 else str(round(valor)))]:
            if v not in hay:
                faltan.append(f"«{crudo}» (de la serie)")
    faltan += [f"{k}, que es una cita: va tal cual en una `- Cita:`" for k, x in (item.get("citas") or {}).items()
               if x and not contiene(citado, x)]
    faltan += [k for k, x in (item.get("nombres") or {}).items()
               if not all(contiene(con_medios, t) for t in ([x] if isinstance(x, str) else filter(palabras_de, x)))]
    if faltan:
        donde = f"no está en {', '.join(h.id for h in suyos)}" if suyos else "no dice de qué `hecho` sale"
        errores.append(f"{que}: {donde}: {'; '.join(dict.fromkeys(faltan))}")
    elif not suyos and pide and not raros:
        errores.append(f"{que}: falta `hecho`, de dónde sale lo que se ve")
    dicho = str(item.get("dicho") or "")
    for h in suyos:
        if (pide == 2 or h.viva) and h.distintas() < 2:
            errores.append(f"{que}: {h.id} tiene una sola fuente y lo que sostiene la historia pide dos distintas")
        if h.acusacion and not set(palabras_de(dicho)) & set(ATRIBUYE):
            errores.append(f"{que}: {h.id} es una acusación: lo que se dice ahí tiene que decir quién acusa o que está por "
                           f"probarse («según la fiscalía…»), y dice «{dicho[:70]}»")
    return errores + (sin_dueno(que, item.get("imagen"), imagenes) if imagenes is not None else [])


def sin_dueno(que: str, rutas, imagenes: dict[str, str]) -> list[str]:
    """Las imágenes del proyecto (una ruta o varias) de las que la investigación no dice de quién son. Una referencia de
    banco (`commons:`…) ya trae su licencia."""
    return [f"{que}: {ARCHIVO} no dice de quién es {r}: `- Imagen: {r} — <archivo, licencia y página>`"
            for r in ([rutas] if isinstance(rutas, str) else rutas or []) if es_local(r) and r not in imagenes]


def errores_del_guion(guion: str, hechos: dict[str, Hecho]) -> list[str]:
    """Los subtítulos ponen en pantalla todo lo que se dice: también esos números y esas citas salen de un hecho."""
    faltan = sin_respaldo(guion, " · ".join(h.texto for h in hechos.values()),
                          " · ".join(c for h in hechos.values() for c in h.citas)) if hechos else []
    return ["guion.md dice, y los subtítulos ponen en pantalla, lo que no está en ningún hecho: "
            + "; ".join(dict.fromkeys(faltan))] if faltan else []


def oracion(crudas: list[str], a: int, b: int) -> str:
    """Lo que se dice de la palabra `a` a la `b`, con su oración entera por los dos lados."""
    while a > 0 and not re.search(r"[.!?…]$", crudas[a - 1]):
        a -= 1
    while b < len(crudas) and not re.search(r"[.!?…]$", crudas[b - 1]):
        b += 1
    return " ".join(crudas[a:b])


def dichos(guion: str, indices: list[int]) -> list[str]:
    """Lo que dice la voz en cada momento, por las palabras donde entran (los `indices` de `anclar`); uno que no se halló
    (-1) lleva el guion entero."""
    crudas = [w for w in guion.split() if palabras_de(w)]
    return [oracion(crudas, i, next((x for x in indices[k + 1:] if x > i), len(crudas))) if i >= 0 else guion
            for k, i in enumerate(indices)]


def preparar(proyecto: Path) -> None:
    """Lo llama el `nuevo.py` de un estilo que pide sus hechos: marca el proyecto (en su package.json) para que sin
    `fuentes/investigacion.md` no se haga el video. Uno de antes no lleva la marca."""
    ficha = Path(proyecto) / "package.json"
    datos = json.loads(ficha.read_text(encoding="utf-8")) if ficha.exists() else {}
    guardar_json(ficha, {**datos, "hermit": {**(datos.get("hermit") or {}), "hechos": True}}, indent=2)


def los_pide(proyecto: Path) -> bool:
    """Si el proyecto nació pidiendo sus hechos (`preparar`)."""
    try:
        datos = json.loads((Path(proyecto) / "package.json").read_text(encoding="utf-8-sig"))
        return bool(datos["hermit"]["hechos"])
    except (OSError, ValueError, KeyError, TypeError):
        return False


class Revision:
    """Lo que devuelve `revisar`: `hechos` (por su id) e `imagenes`, lo leído; `errores`, lo que para; `avisos`, lo que no."""

    def __init__(self):
        self.hechos: dict[str, Hecho] = {}
        self.imagenes: dict[str, str] = {}
        self.errores: list[str] = []
        self.avisos: list[str] = []


def revisar(proyecto: Path, guion: str, pantalla: list[dict], exige: bool | None = None) -> Revision:
    """
    Todo lo que se dice y sale en pantalla contra `fuentes/investigacion.md`. `guion` es lo que se narra; `pantalla`, una
    por cada cosa que sale, en orden (`errores_de` dice sus claves). En vez de `dicho` puede llevar la `palabra` donde entra
    (y su `vez`), y lo dicho se busca en el guion; sin ninguna de las dos (la portada), cuentan sus propios textos.
    `exige`: si lo que falla para. Un estilo que siempre pidió sus hechos da `True`. Uno que empieza a pedirlos no lo dice: para
    en un proyecto que nació con `preparar`, y en uno de antes sale en un solo aviso, de una línea.
    """
    r, archivo = Revision(), Path(proyecto) / ARCHIVO
    exige = los_pide(proyecto) if exige is None else exige
    if not archivo.exists():
        if exige:
            r.errores.append(f"falta {ARCHIVO}: un apartado `## H1 · <qué>` por hecho, con su `- Dato:` y sus `- Fuente:`")
        else:
            r.avisos.append(f"este proyecto es de antes y no tiene {ARCHIVO}: nadie comprobó sus datos")
        return r
    try:
        texto = archivo.read_text(encoding="utf-8-sig")
    except UnicodeDecodeError:
        texto, malos = "", [f"{ARCHIVO} no está en UTF-8: reescríbelo"]
    else:
        r.hechos, malos = leer_hechos(texto)
        malos = [f"{ARCHIVO}: {m}" for m in malos]
        if malo := roto(texto):
            malos.insert(0, f"{ARCHIVO} tiene la codificación rota («{malo}»): UTF-8 leído como latin-1; reescríbelo en UTF-8")
        r.imagenes = leer_imagenes(texto)
    if r.hechos:
        malos += errores_del_guion(guion, r.hechos)
        # Dos cosas que entran en la misma palabra son un solo momento.
        donde = lambda x: (x["palabra"], x.get("vez")) if x.get("palabra") and "dicho" not in x else None
        entran = [{"palabra": k[0], "vez": k[1]} for k, _ in groupby(filter(None, map(donde, pantalla)))]
        van, antes, dicho = iter(dichos(guion, anclar(entran, palabras_de(guion), "el guion")[0])), None, ""
        for x in pantalla:
            if (k := donde(x)) and k != antes:
                antes, dicho = k, next(van)
            suyo = dicho if k else x.get("dicho", " ".join(filter(None, x.get("textos") or [])))
            malos += errores_de({**x, "dicho": suyo}, r.hechos, r.imagenes)
    if exige:
        r.errores = malos
    elif not r.hechos:
        r.avisos.append(f"este proyecto es de antes y {ARCHIVO} no lleva sus hechos: nadie comprobó sus datos")
    elif malos:
        r.avisos.append(_de_antes(malos, ARCHIVO))
    return r


def _de_antes(malos: list[str], archivo: str) -> str:
    hay = f"{len(malos)} cosas no cuadran" if len(malos) > 1 else "algo no cuadra"
    return (f"este proyecto es de antes y no para, pero {hay} con {archivo}: "
            + " · ".join(malos[:DICE]) + (f" (y {len(malos) - DICE} más)" if malos[DICE:] else ""))


# ---------- Un estilo con sus hechos en un archivo suyo ----------

def cifras_sin_dato(texto: str, respaldo: dict, idioma: str = "es-419") -> list[str]:
    """Las cifras de un texto, con dígitos o con palabras, que no salen de `respaldo` (el de `revisar_datos`), tal como se
    dijeron. Vale el redondeo. Hasta diez y con palabras («dos países») no es un dato, salvo que lleve su medida detrás."""
    valores = [float(v) for v in respaldo["valores"]]
    valores += [n["valor"] for t in respaldo["textos"] for n in numeros_de(t, idioma)]
    anos = {float(abs(a)) for a in respaldo["anos"]}
    lapsos = {float(v) for v in respaldo.get("lapsos") or ()}
    fuera = []
    for n in numeros_de(texto, idioma):
        suelta = n["palabras"] and n["valor"] <= 10 and not n["dec"] and not n["medida"]
        lapso = n["tiempo"] and (n["valor"] in lapsos or n["valor"] * 100 in lapsos)
        if not (suelta or lapso or n["valor"] in anos or any(iguales(v, n) for v in valores)):
            fuera.append(n["dicho"])
    return fuera


def revisar_datos(proyecto: Path, textos: list[tuple[str, str]], respaldo: dict, archivo: str, idioma: str = "es-419") -> Revision:
    """
    Lo que se dice y sale en pantalla (`textos`: dónde y qué) contra los hechos de un estilo que los guarda en `archivo`, cada
    uno con su fuente. `respaldo` es lo que ese archivo sostiene: `textos` (los datos y los nombres), `valores`, `anos`,
    `lapsos` (cuánto va de una fecha a otra) y `meses` (los de sus fechas, con las tres letras de `MESES`).
    Una cifra sin su dato para siempre. Un mes o una cita entre comillas, en un proyecto que nació con `preparar`; en uno de
    antes, un aviso.
    """
    r, nuevos = Revision(), []
    todo = " · ".join(respaldo["textos"])
    suyos = meses(todo) | set(respaldo.get("meses") or ())
    for donde, texto in textos:
        falta = lambda que: f"{donde}: {que} no está en {archivo}: corrígelo, o añade el hecho de donde sale, con su fuente, a `hechos`"
        r.errores += [falta(f"«{c}»") for c in cifras_sin_dato(texto, respaldo, idioma)]
        nuevos += [falta(f"«{m}» (el mes)") for m in sorted(meses(texto) - suyos)]
        nuevos += [falta(f"la cita «{c[:60]}», palabra por palabra,") for c in citas(texto) if not contiene(todo, c)]
    if los_pide(proyecto):
        r.errores += nuevos
    elif nuevos:
        r.avisos.append(_de_antes(nuevos, archivo))
    return r
