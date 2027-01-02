"""comic_dibujos.py — los dibujos del aspecto cómic: lo que dice `dibujos.json`, el pedido de cada uno y su recorte.

    d = Dibujos(PROYECTO, "vertical"); d.errores
    d.prompt("3-taller")          # el pedido entero, en inglés
    d.preparar({"3-taller": 1.7}) # los que se usan, limpios, en public/dibujos/, y d.medidas

Cada dibujo se pide sobre un magenta liso, y aquí se desmezcla: cada punto es dibujo + magenta, y se sabe cuánto hay de
cada uno (en este arte el verde nunca queda por debajo del rojo y del azul), así que salen limpios también los cables, el
humo fino y los huecos. Uno con transparencia, del usuario, entra tal cual. COMIC.md dice cómo se escribe `dibujos.json`.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa hacer.py
from disco import guardar_json  # noqa: E402

CARPETA, LISTOS = "fuentes/dibujos", "public/dibujos"
TIPOS = (".png", ".jpg", ".jpeg", ".webp")
TAMANOS = {"9:16": (756, 1344), "16:9": (1344, 756), "1:1": (1024, 1024)}
# Si cambia cómo se limpia un dibujo, se limpian todos otra vez.
LIMPIEZA = 2
# De cada dibujo recortado se guarda qué llena, en una cuadrícula de este lado: con eso se sabe a quién taparía.
FORMA = 24

ESTILO = ("Original comic book illustration: bold hand-inked black outlines of varying thickness, flat strong colours (vermilion red, "
          "mustard yellow, teal, deep navy blue, warm cream), hard-edged cel shadows, visible halftone dots only in the mid-tones, slight "
          "paper texture, energetic and friendly tone. It is a drawing, never a photograph or a realistic portrait.")
LIMPIO = "No text, no letters, no numbers, no signs, no logos, no speech balloons, no panel borders, no watermark."
MAGENTA = ("Isolated on a perfectly flat, uniform pure magenta background (#FF00FF): no shadow on the background, no gradient, no magenta, "
           "pink or purple anywhere in the drawing, clean hard edges, everything opaque.")
PLACA = ("Background plate, full bleed, no people in the foreground, empty centre so that a character can be placed on top, the important "
         "things inside the central 80 percent.")
LLENA = "Full bleed illustration, the important things inside the central 80 percent."
CERCA = ("Close-up of what the reference image shows: the face and shoulders (or the named detail) fill the frame almost edge to edge, redrawn "
         "with full ink detail at this size, never an enlargement and never the whole figure.")
# Lo que convertiría un personaje de cómic en un retrato.
RETRATO = re.compile(r"photo[ -]?realis|photographic (portrait|style)|(a|real|realistic) photo(graph)? of|fotorreal|realistic portrait|retrato realista|hyper ?realis|hiperreal", re.I)
CLAVES = {"que", "formato", "recorta", "personajes", "puntos", "piezas", "bruma", "parches", "suyo", "cerca", "nombre"}


def es_punto(v) -> bool:
    return isinstance(v, list) and len(v) == 2 and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in v)


class Vacio(Exception):
    """Un dibujo que no se puede recortar."""


class Dibujos:
    """`dibujos.json` leído. `errores`, todo lo que falla de su forma, de una vez."""

    def __init__(self, proyecto: Path, formato: str):
        self.proyecto, self.formato = Path(proyecto), formato
        self.errores: list[str] = []
        self.medidas: dict[str, list[int]] = {}
        self.datos: dict = {}
        archivo = self.proyecto / "dibujos.json"
        try:
            self.datos = json.loads(archivo.read_text(encoding="utf-8-sig"))
        except FileNotFoundError:
            self.errores.append("falta dibujos.json en la raíz del proyecto: los personajes, la época y cada dibujo (COMIC.md)")
        except ValueError as e:
            self.errores.append(f"dibujos.json no es JSON: {e}")
        if not isinstance(self.datos, dict):
            self.datos = {}
        self.personajes = self.datos.get("personajes") if isinstance(self.datos.get("personajes"), dict) else {}
        self.dibujos = self.datos.get("dibujos") if isinstance(self.datos.get("dibujos"), dict) else {}
        try:
            self._listos = json.loads((self.proyecto / LISTOS / "medidas.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self._listos = {}
        if not self.errores:
            self._revisa()

    # ---------- la forma ----------
    def _revisa(self) -> None:
        mal = self.errores.append
        if sobran := set(self.datos) - {"epoca", "lugar", "estilo", "personajes", "dibujos"}:
            mal(f"dibujos.json: clave(s) que no van: {', '.join(sorted(sobran))}")
        for k, para in (("epoca", "el año: nada más moderno entra en un dibujo"), ("lugar", "la ciudad y el país")):
            if not isinstance(self.datos.get(k), str) or not self.datos[k].strip():
                mal(f"dibujos.json: falta `{k}`, en inglés ({para})")
        if not self.dibujos:
            mal('dibujos.json: falta `dibujos`: {"1-fondo": {"que": "…"}}')
        for n, p in self.personajes.items():
            if not isinstance(p, dict) or not isinstance(p.get("es"), str) or len(p["es"].split()) < 12:
                mal(f"dibujos.json: el personaje «{n}» lleva `es`, su ficha en inglés: edad, cuerpo, cara, pelo, ropa y colores (12 palabras o más)")
                continue
            if sobran := set(p) - {"es", "murio", "hecho", "inventado", "referencia", "nombre"}:
                mal(f"dibujos.json: el personaje «{n}» no lleva {', '.join(sorted(sobran))}")
            self._nombre_mal(f"dibujos.json: el personaje «{n}»", p)
            if not p.get("inventado") and isinstance(suyo := p.get("nombre"), str) and suyo.strip():
                dicen = [self.datos.get("estilo"), p["es"], *(d.get("que") for d in self.dibujos.values() if isinstance(d, dict))]
                if any(isinstance(t, str) and suyo.strip().lower() in t.lower() for t in dicen):
                    mal(f"dibujos.json: el nombre de «{suyo.strip()}» está en lo que se pide dibujar: descríbelo por su ficha, sin nombrarlo")
            if not p.get("inventado") and not (isinstance(p.get("murio"), int) and p.get("hecho")):
                mal(f"dibujos.json: «{n}» es una persona real: solo se dibuja si ya murió. Pon `murio` (el año) y el `hecho` que lo dice; "
                    'si es alguien sin nombre (un vecino, un soldado), `"inventado": true`')
            if RETRATO.search(p["es"]):
                mal(f"dibujos.json: «{n}» se pide como un retrato realista, y aquí es un personaje de cómic: quita «{RETRATO.search(p['es'])[0]}»")
            if p.get("referencia") not in (None, *self.dibujos):
                mal(f"dibujos.json: la `referencia` de «{n}» no está en `dibujos`")
        for n, d in self.dibujos.items():
            que = f"dibujos.json: «{n}»"
            if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,40}", n):
                mal(f"{que}: el nombre va en minúsculas, números y guiones")
            if not isinstance(d, dict):
                mal(f"{que} es un objeto con su `que`")
                continue
            if sobran := set(d) - CLAVES:
                mal(f"{que} no lleva {', '.join(sorted(sobran))} (lleva {', '.join(sorted(CLAVES))})")
            self._nombre_mal(que, d)
            if (c := d.get("cerca")) is not None and (c not in self.dibujos or c == n or (isinstance(self.dibujos[c], dict) and self.dibujos[c].get("cerca"))):
                mal(f"{que}: `cerca` es el nombre del dibujo entero del que es un acercamiento (y que no sea otro acercamiento)")
            if not d.get("suyo") and (not isinstance(d.get("que"), str) or len(d["que"].split()) < 6):
                mal(f"{que}: `que` dice en inglés lo que se ve (6 palabras o más); un dibujo del usuario, `\"suyo\": true`")
            elif isinstance(d.get("que"), str) and RETRATO.search(d["que"]):
                mal(f"{que}: pide una foto («{RETRATO.search(d['que'])[0]}»), y este aspecto es dibujado")
            if d.get("formato") not in (None, *TAMANOS):
                mal(f"{que}: `formato` es {', '.join(TAMANOS)}")
            for p in d.get("personajes") or []:
                if p not in self.personajes:
                    mal(f"{que}: el personaje «{p}» no tiene su ficha en `personajes`")
            for k, v in (d.get("puntos") or {}).items():
                if not es_punto(v) or not all(-0.2 <= x <= 1.2 for x in v):
                    mal(f"{que}: el punto «{k}» es [x, y], de 0 a 1 dentro del dibujo")
            for k, v in (d.get("piezas") or {}).items():
                if not (isinstance(v, dict) and isinstance(v.get("borde"), list) and len(v["borde"]) >= 3 and all(map(es_punto, v["borde"]))):
                    mal(f'{que}: la pieza «{k}» es {{"borde": [[x, y], …]}}, el polígono que la rodea, de 0 a 1')

    # ---------- dónde está cada uno ----------
    def archivo(self, nombre: str) -> Path | None:
        return next((f for t in TIPOS if (f := self.proyecto / CARPETA / f"{nombre}{t}").exists()), None)

    def faltan(self, usados) -> list[str]:
        return [n for n in dict.fromkeys(u.split("#")[0] for u in usados) if n in self.dibujos and not self.archivo(n)]

    def formato_de(self, nombre: str) -> str:
        d = self.dibujos[nombre]
        return d.get("formato") or ("9:16" if self.formato == "vertical" else "16:9")

    def tamano(self, nombre: str) -> tuple[int, int]:
        """El ancho y el alto del dibujo entero, en sus px; el de su formato si todavía no está."""
        base = nombre.split("#")[0]
        if f := self.archivo(base):
            from PIL import Image
            with Image.open(f) as im:
                return im.size
        return TAMANOS[self.formato_de(base)]

    def caja(self, nombre: str) -> list[int]:
        """Lo que ocupa lo dibujado, en px del dibujo entero: [x0, y0, x1, y1]."""
        if (m := self._listos.get(nombre)) and self.archivo(nombre.split("#")[0]):
            return m["caja"]
        w, h = self.tamano(nombre)
        base, _, pieza = nombre.partition("#")
        if pieza:
            xs, ys = zip(*self.dibujos[base]["piezas"][pieza]["borde"])
            return [round(max(0, min(xs)) * w), round(max(0, min(ys)) * h), round(min(1, max(xs)) * w), round(min(1, max(ys)) * h)]
        return [0, 0, w, h]

    def punto(self, nombre: str, p) -> list[float]:
        """Un punto por su nombre («cara») o en [x, y] de 0 a 1, en px del dibujo."""
        w, h = self.tamano(nombre)
        if isinstance(p, str):
            p = (self.dibujos[nombre.split("#")[0]].get("puntos") or {})[p]
        return [p[0] * w, p[1] * h]

    def llena(self, nombre: str, x: float, y: float) -> bool:
        """Si el dibujo ya recortado tiene algo en ese punto suyo (px del dibujo). Sin recortar todavía no se sabe: no."""
        x0, y0, x1, y1 = self.caja(nombre)
        forma = self._listos.get(nombre, {}).get("forma")
        if not forma or not (x0 <= x < x1 and y0 <= y < y1) or not self.archivo(nombre.split("#")[0]):
            return False
        return forma[int((y - y0) / (y1 - y0) * FORMA)][int((x - x0) / (x1 - x0) * FORMA)] == "1"

    def tiene(self, nombre: str, punto: str) -> bool:
        return punto in (self.dibujos.get(nombre.split("#")[0], {}).get("puntos") or {})

    # ---------- cómo se llama ----------
    def nombre_de(self, n: str) -> str:
        """Cómo lo lee el usuario, en su idioma: su `nombre` o, sin él, lo que dice su id. No va nunca en el pedido de una imagen."""
        suyo = (self.dibujos.get(n) or self.personajes.get(n) or {}).get("nombre")
        return suyo.strip() if isinstance(suyo, str) and suyo.strip() else re.sub(r"^\d+-", "", n).replace("-", " ").capitalize()

    def sin_nombre(self) -> list[str]:
        return [n for d in (self.personajes, self.dibujos) for n, x in d.items() if isinstance(x, dict) and not x.get("nombre")]

    def _nombre_mal(self, que: str, x: dict) -> None:
        if "nombre" in x and not (isinstance(x["nombre"], str) and 0 < len(x["nombre"].strip()) <= 40):
            self.errores.append(f"{que}: `nombre` es cómo lo lee el usuario, en su idioma y en 40 letras o menos («Barco Yelcho»)")

    # ---------- el pedido ----------
    def recorta(self, nombre: str) -> bool:
        return self.dibujos[nombre].get("recorta", "fondo" not in nombre)

    def prompt(self, nombre: str) -> str:
        """Lo que se ve, quién sale y las reglas de todos: época, lugar, sin letras y el magenta de lo que se recorta."""
        d = self.dibujos[nombre]
        # El nombre de nadie va en el pedido: se pide un personaje por su ficha, no el parecido de una persona.
        suyos, igual = d.get("personajes") or [], "; exactly the same faces, clothes and colours as in the reference image" if self.referencias(nombre) else ""
        quien = [f"{f'Character {k + 1}' if len(suyos) > 1 else 'Character'}: {self.personajes[n]['es'].rstrip('.')}. A simplified comic character, not a portrait{igual}."
                 for k, n in enumerate(suyos)]
        ancho = {"9:16": "Vertical 9:16.", "16:9": "Horizontal 16:9.", "1:1": "Square 1:1."}[self.formato_de(nombre)]
        return " ".join([d["que"].strip().rstrip(".") + ".", *([CERCA] if d.get("cerca") else []), *quien, ancho, MAGENTA if self.recorta(nombre) else PLACA if "fondo" in nombre else LLENA,
                         (self.datos.get("estilo") or ESTILO).strip(), f"Set in {self.datos['lugar']}, {self.datos['epoca']}: only clothes, buildings, "
                         "vehicles and objects of that place and time, nothing modern.", LIMPIO])

    def referencias(self, nombre: str) -> list[str]:
        """Los dibujos que van de referencia: el de cada personaje suyo, para que no cambie de un plano a otro, y el entero si es un acercamiento."""
        cerca = [c] if (c := self.dibujos[nombre].get("cerca")) else []
        return list(dict.fromkeys(cerca + [r for p in self.dibujos[nombre].get("personajes") or [] if (r := self.personajes[p].get("referencia")) and r != nombre]))

    def orden(self) -> list[str]:
        """Primero los que sirven de referencia, y cada acercamiento después de su dibujo entero."""
        primero = [p["referencia"] for p in self.personajes.values() if p.get("referencia")]
        return [n for n in sorted(dict.fromkeys([*primero, *self.dibujos]), key=lambda n: bool(self.dibujos[n].get("cerca"))) if not self.dibujos[n].get("suyo")]

    # ---------- el recorte ----------
    def preparar(self, usados: dict[str, float]) -> None:
        """Los dibujos usados, limpios, en `public/dibujos/`. `usados`: cada uno con lo más que se agranda en pantalla (px del cuadro
        por px del dibujo): de ahí sale a qué tamaño se guarda. Uno que no cambió no se limpia otra vez."""
        casa = self.proyecto / LISTOS
        casa.mkdir(parents=True, exist_ok=True)
        fuera: dict[str, dict] = {}
        for base in dict.fromkeys(u.split("#")[0] for u in usados):
            f, d = self.archivo(base), self.dibujos[base]
            suyas = [u for u in usados if u.split("#")[0] == base]
            k = {u: 2 if usados[u] <= 2.3 else 4 if usados[u] <= 4.2 else 6 for u in suyas}
            firma = hashlib.sha1(f.read_bytes() + json.dumps([LIMPIEZA, {x: d.get(x) for x in ("recorta", "piezas", "bruma", "parches")}, k], sort_keys=True).encode()).hexdigest()[:16]
            if all((v := self._listos.get(u)) and v.get("firma") == firma and (casa / f"{textura(u)}.png").exists() for u in suyas):
                fuera |= {u: self._listos[u] for u in suyas}
                continue
            print(f"  recorto {base}…", flush=True)
            fuera |= {u: {**m, "firma": firma} for u, m in limpiar(f, d, self.recorta(base), k, casa).items()}
        for viejo in casa.glob("*.png"):
            if viejo.stem not in {textura(u) for u in fuera}:
                viejo.unlink()
        guardar_json(casa / "medidas.json", fuera)
        self._listos = fuera
        self.medidas = {textura(u): v["caja"] for u, v in fuera.items()}


def textura(nombre: str) -> str:
    """El nombre del archivo de un dibujo o de una pieza suya («1-plaza#farol»)."""
    return nombre.replace("#", "--")


def _desenfoca(a, s):
    from PIL import Image, ImageFilter
    import numpy as np
    return np.dstack([np.asarray(Image.fromarray(a[..., i].clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s))) for i in range(a.shape[2])]).astype(np.float32)


def desmezcla(im, bruma: bool = False):
    """El dibujo sin su magenta: color multiplicado por su alfa, y el alfa. `bruma`: la gente del fondo que vino en morado
    traslúcido queda opaca y de un gris cálido."""
    import numpy as np
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    m = np.clip(np.minimum(a[..., 0], a[..., 2]) - a[..., 1], 0, None)
    tope = min(np.percentile(m, 99), 250) or 1
    alfa = np.clip((1 - np.clip(m / tope, 0, 1) - .05) / .93, 0, 1)
    pre = np.clip(np.stack([a[..., 0] - m, a[..., 1], a[..., 2] - m], -1), 0, 255) * np.clip(alfa * 50, 0, 1)[..., None]
    if bruma:
        n = np.clip((alfa - .14) * 2.1, 0, 1)
        gris, w = np.clip(a[..., 1:2] * [1.24, 1.19, 1.17] + [16, 15, 20], 0, 240), np.clip((m - 3) / 14, 0, 1)[..., None]
        pre = pre * (n / np.maximum(alfa, .01))[..., None] * (1 - w) + gris * n[..., None] * w
        alfa = n
    return np.dstack([np.minimum(pre, 255 * alfa[..., None]), alfa * 255])


def agranda(p, k: int):
    """El doble o más, con el trazo afilado y sin pasarse de lo que había alrededor: no deja un filo blanco junto a la tinta."""
    import numpy as np
    from PIL import Image
    h, w = p.shape[:2]
    crece = lambda q, modo: np.dstack([np.asarray(Image.fromarray(q[..., i].astype(np.float32)).resize((w * k, h * k), modo)) for i in range(q.shape[2])])
    o = crece(p, Image.BICUBIC if k > 3 else Image.LANCZOS)
    o = o + (o - _desenfoca(o, (.55 if k <= 2.5 else .42) * k)) * (.75 if k <= 2.5 else 1.5)
    a = np.pad(p, ((1, 1), (1, 1), (0, 0)), mode="edge")
    v = np.stack([a[1 + i:h + 1 + i, 1 + j:w + 1 + j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    return np.clip(np.clip(o, crece(v.min(0), Image.BILINEAR), crece(v.max(0), Image.BILINEAR)), 0, 255)


def _sin_rosa(c, al, k: int):
    """Quita el rosa que el JPG corre hacia adentro: solo junto al borde, y solo en lo cálido. Muy agrandado, el borde de fuera es tinta."""
    import numpy as np
    from PIL import Image, ImageFilter
    chico = Image.fromarray(al[::k, ::k, 0].astype(np.uint8)).filter(ImageFilter.MinFilter(15)).resize((al.shape[1], al.shape[0]), Image.BILINEAR)
    junto = np.clip(1 - np.asarray(chico).astype(np.float32) / 255, 0, 1)
    R, G, B = c[..., 0], c[..., 1], c[..., 2]
    rosa = np.clip((B - G * .84) / (G * .2 + 6), 0, 1) * np.clip((R - B + 14) / 22, 0, 1) * junto
    c = np.dstack([R + (np.minimum(R, G * 1.42 + 6) - R) * rosa, G, B + (np.minimum(B, G * .84) - B) * rosa])
    m = np.clip(np.minimum(c[..., 0], c[..., 2]) - c[..., 1] - 6, 0, None)
    c[..., 0] -= m
    c[..., 2] -= m
    if k >= 6:
        c = np.clip((c * np.clip((al / 255 - .4) / .55, 0, 1) - 105) * 1.16 + 105, 0, 255)
    return c


def _tapa(a, parche: list[float]) -> None:
    """Un trozo del fondo tapado con otro del mismo horizonte: [x0, y0, x1, y1, desde qué x se copia], de 0 a 1."""
    import numpy as np
    h, w = a.shape[:2]
    x0, y0, x1, y1, de = (round(v * n) for v, n in zip(parche, (w, h, w, h, w)))
    o = a[y0:y1, de:de + x1 - x0].copy()
    f = lambda n, b: np.clip(np.minimum(np.arange(n) + 1, n - np.arange(n)) / b, 0, 1)
    peso = (f(y1 - y0, 5)[:, None] * f(x1 - x0, 7)[None])[..., None]
    o += a[y0:y0 + 4, x0:x1].mean((0, 1)) - o[:4].mean((0, 1))
    a[y0:y1, x0:x1] = a[y0:y1, x0:x1] * (1 - peso) + np.clip(o, 0, 255) * peso


def limpiar(archivo: Path, d: dict, recorta: bool, k: dict[str, int], casa: Path) -> dict[str, dict]:
    """Un dibujo y sus piezas, a `casa`. Una pieza sale de su dibujo, que se queda sin ella (salvo con `"queda": true`)."""
    import numpy as np
    from PIL import Image, ImageDraw
    im = Image.open(archivo)
    base = archivo.stem
    fuera: dict[str, dict] = {}

    def guarda(nombre: str, p, caja) -> None:
        x0, y0, x1, y1 = caja
        n = k.get(nombre, 2)
        q = agranda(np.ascontiguousarray(p[y0:y1, x0:x1]).astype(np.float32), n)
        if q.shape[2] == 4:
            al = q[..., 3:]
            c = np.where(al > 1, q[..., :3] * 255 / np.maximum(al, 1), 0)
            c = _sin_rosa(c, al, n) if recorta and not con_alfa else c
            q = np.dstack([np.clip(c, 0, 255), np.clip((al - 160) * 2.6 + 128, 0, 255) if n >= 6 else al])
        Image.fromarray(q.astype(np.uint8)).save(casa / f"{textura(nombre)}.png", compress_level=2)
        trozo = Image.fromarray((p[y0:y1, x0:x1, 3] if p.shape[2] == 4 else np.full((y1 - y0, x1 - x0), 255)).astype(np.uint8))
        lleno = np.asarray(trozo.resize((FORMA, FORMA), Image.BOX)) > 127
        fuera[nombre] = {"caja": [int(v) for v in caja], "forma": ["".join("1" if c else "0" for c in fila) for fila in lleno]}

    con_alfa = im.mode in ("RGBA", "LA", "P") and im.convert("RGBA").getextrema()[3][0] < 250
    if not recorta and not con_alfa:
        a = np.asarray(im.convert("RGB")).astype(np.float32).copy()
        for parche in d.get("parches") or []:
            _tapa(a, parche)
        guarda(base, a, (0, 0, im.width, im.height))
        return fuera
    if con_alfa:
        a = np.asarray(im.convert("RGBA")).astype(np.float32)
        p = np.dstack([a[..., :3] * a[..., 3:] / 255, a[..., 3:]])
    else:
        p = desmezcla(im, bool(d.get("bruma")))

    def caja_de(q, orilla=3):
        y, x = np.where(q[..., 3] > 16)
        if not len(x):
            raise Vacio(f"el dibujo {archivo.name} se quedó vacío al recortarlo: mira si viene sobre magenta liso (#FF00FF), o repítelo (dibujos.py --otra {base})")
        return [max(0, x.min() - orilla), max(0, y.min() - orilla), min(im.width, x.max() + 1 + orilla), min(im.height, y.max() + 1 + orilla)]

    for nombre, pieza in (d.get("piezas") or {}).items():
        M = Image.new("L", im.size, 0)
        ImageDraw.Draw(M).polygon([(x * im.width, y * im.height) for x, y in pieza["borde"]], fill=255)
        mascara = (np.asarray(M) > 0)[..., None]
        if f"{base}#{nombre}" in k:
            z = p * mascara
            guarda(f"{base}#{nombre}", z, caja_de(z))
        if not pieza.get("queda"):
            p = p * ~mascara
    if base in k:
        guarda(base, p, caja_de(p))
    return fuera
