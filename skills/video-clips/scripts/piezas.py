"""piezas.py — lo propio de un clip, montado como un proyecto del Editor: el gancho, la introducción narrada, la tarjeta de
contexto, el comentario al final y, en la compilación, sus capítulos.

Una `Mesa` junta los videos de la pista principal y calcula en qué segundo cae cada uno, como `unir.py`; encima van filas del
Editor: textos, subtítulos, imágenes con su movimiento y audios. `hacer.py` la escribe en `recortes.json` y la exporta con
`unir.py`: lo que se ve en el MP4 es lo que la persona abre y cambia.

Nada de esto tapa una cara: `libre` elige sitio con las cajas de las caras que se saben.
"""
import re
import sys
import unicodedata
from pathlib import Path

# La suya y la de video-base: con `python -I` ninguna está.
sys.path.append(str(Path(__file__).resolve().parent))
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))

import sellos

FPS = 30
# Lo que `unir.py` solapa en un corte seco cuando el montaje lleva alguna transición (`CORTE_SUTIL`).
CORTE_SUTIL = 0.02
# Los textos que guarda el Editor en un proyecto (`TOPE_TEXTOS` de shared/recortes.ts): con más, perdería los últimos.
TOPE_TEXTOS = 40
# Palabras por segundo: cuando no hay voz, lo que se tarda en leer; y cuánto antes de hablar empieza la imagen.
LEE, RESPIRO, COLA = 2.6, 0.12, 0.35
# Lo que sigue la imagen tras la última palabra del comentario: que dé tiempo a leer lo que queda.
QUEDA = 1.6
# De cuánto en cuánto suena el video de debajo mientras se comenta, con voz y sin ella.
DEBAJO, SOLO = 0.1, 0.5
# Lo que ocupa del cuadro el panel del comentario.
PARTE = 0.4
# Un plano quieto más largo que esto se hace largo.
PLANO = 4.5


def cuadro(s: float) -> float:
    """Los segundos, en cuadros enteros."""
    return round(s * FPS) / FPS


def frases(texto: str, tope: int = 8) -> list[str]:
    """Un texto en trozos que se leen de una vez: por frase y, si es larga, por sus comas o sus palabras."""
    fuera: list[str] = []
    for f in re.findall(r"[^.!?…]+[.!?…]*", " ".join(texto.split())):
        ps = f.split()
        while len(ps) > tope:
            coma = next((k for k in range(min(tope, len(ps) - 2), 2, -1) if ps[k - 1][-1] in ",;:"), None)
            corte = coma or (tope if len(ps) >= tope + 3 else (len(ps) + 1) // 2)
            fuera.append(" ".join(ps[:corte]))
            ps = ps[corte:]
        if ps:
            fuera.append(" ".join(ps))
    return fuera


def decir(texto: str, segmentos: list[dict] | None, voz: float) -> list[tuple[float, float, str]]:
    """Cada palabra del `texto` con su tiempo, desde el 0 de la voz. Con lo que oyó el transcriptor (`segmentos`), dentro de
    lo que de verdad se habla; las palabras son siempre las escritas, no las que él creyó oír. Sin voz, a ritmo de lectura."""
    largo = lambda p: len(re.sub(r"\W", "", p)) + 1

    def repartir(ps: list[str], tramos: list[tuple[float, float]]) -> list[tuple[float, float, str]]:
        habla, peso = sum(b - a for a, b in tramos), sum(map(largo, ps))

        def en(x: float) -> float:
            for a, b in tramos:
                if x <= b - a + 1e-9:
                    return a + x
                x -= b - a
            return tramos[-1][1]

        van, x = [], 0.0
        for p in ps:
            y = x + habla * largo(p) / peso
            van.append((en(x + 1e-6), en(y), p))
            x = y
        return van

    ps = texto.split()
    tramos = [(float(s["start"]), float(s["end"])) for s in segmentos or [] if float(s["end"]) > float(s["start"])]
    if not tramos:
        return repartir(ps, [(0.0, voz)])
    # Una frase por tramo es lo normal: cada una con el suyo, y un error en una no corre las demás.
    suyas = re.findall(r"[^.!?…]+[.!?…]*", " ".join(ps))
    if len(suyas) == len(tramos):
        return [w for f, t in zip(suyas, tramos) for w in repartir(f.split(), [t])]
    return repartir(ps, tramos)


def cuando(palabra: str, dichas: list[tuple[float, float, str]]) -> float | None:
    """En qué segundo se dice `palabra` (una o varias seguidas)."""
    from momentos import palabras_de

    busca, hay = palabras_de(palabra), [(a, w) for a, _, t in dichas for w in palabras_de(t)]
    return next((hay[k][0] for k in range(len(hay) - len(busca) + 1) if [w for _, w in hay[k:k + len(busca)]] == busca), None) if busca else None


def tocan(a: tuple, b: tuple) -> float:
    """Cuánto de la caja `b` tapa la `a`, de 0 a 1. Una caja: (x0, y0, x1, y1), en partes del cuadro."""
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    return max(w, 0) * max(h, 0) / max((b[2] - b[0]) * (b[3] - b[1]), 1e-6) if w > 0 and h > 0 else 0.0


def libre(candidatos: dict, caras: list[tuple]) -> tuple[str, float]:
    """El primer sitio que no tapa ninguna cara o, si todos tapan, el que menos; y cuánto tapa."""
    tapa = {k: max((tocan(c, cara) for cara in caras), default=0.0) for k, c in candidatos.items()}
    k = next((k for k, v in tapa.items() if v < 0.02), None) or min(tapa, key=tapa.get)
    return k, tapa[k]


def sin_sueltas(filas: list[dict]) -> list[dict]:
    """Las líneas de subtítulos sin una última palabra sola: va con la anterior o, si esa ya es larga, le pide una."""
    van: list[dict] = []
    for f in filas:
        ws, antes = f["palabras"], van[-1] if van else None
        if len(ws) == 1 and antes and ws[0]["s"] - antes["fin"] < 0.35 and antes["texto"][-1] not in ".?!…":
            otras = antes["palabras"]
            corta = len(otras) < 3 or len(antes["texto"]) + len(f["texto"]) < 20
            nuevas = [[*otras, *ws]] if corta else [otras[:-1], [otras[-1], *ws]]
            van.pop()
        else:
            nuevas = [ws]
        van += [{**f, "inicio": n[0]["s"], "fin": n[-1]["e"], "texto": " ".join(w["t"] for w in n), "palabras": n,
                 **({"ancla": {**f["ancla"], "palabras": n}} if f.get("ancla") else {})} for n in nuevas]
    return [{**f, "id": f"sub-{k + 1}"} for k, f in enumerate(van)]


class Mesa:
    """El montaje de un video: sus piezas en la pista principal y, encima, las filas del Editor."""

    def __init__(self, carpeta: Path, dentro: Path, ancho: int, alto: int, forma: str, acento: str, idioma: str = "es-419",
                 firma: str = "") -> None:
        # `carpeta`, la del proyecto del Editor; `dentro`, donde van las piezas que este montaje hace.
        self.dentro = dentro
        self.carpeta, self.ancho, self.alto, self.vertical = carpeta, ancho, alto, alto > ancho
        self.sello, self.forma, self.acento = sellos.SELLOS[forma], forma, acento
        self.fijos, self.firma = sellos.FIJOS[idioma], firma
        self.videos: list[dict] = []
        self.textos: list[dict] = []
        self.imagenes: list[dict] = []
        self.audios: list[dict] = []
        self.subtitulos: list[dict] = []
        self.sub_estilo: dict = {}
        self.avisos: list[str] = []
        # Con muchos textos: 1, los renglones de un bloque van en una sola fila; 2, además, lo que se comenta va de subtítulo.
        self.apretado = 0
        self.S: dict[str, float] = {}
        self.comenta: set[str] = set()  # las piezas donde habla quien comenta: ahí sube la música
        self.maestro = ""  # la pieza que es la copia sin textos del clip; las demás son fuentes declaradas

    # ---------- La pista principal ----------

    def video(self, quien: str, archivo: Path, dur: float, ajuste: dict | None = None, lleva: tuple | None = None) -> None:
        """Una pieza más. `lleva`: la transición hacia la siguiente, (tipo, segundos, ajustes)."""
        self.videos.append({"id": quien, "archivo": archivo, "dur": cuadro(dur), "ajuste": ajuste or {}, "lleva": lleva})

    def cerrar(self) -> None:
        """Dónde empieza cada pieza en la salida: la cuenta de `unir.py`."""
        hay, t = any(v["lleva"] for v in self.videos[:-1]), 0.0
        for v, sigue in zip(self.videos, [*self.videos[1:], None]):
            self.S[v["id"]] = t
            solapa = 0.0
            if sigue:
                solapa = min(v["lleva"][1], min(v["dur"], sigue["dur"]) - 0.2) if v["lleva"] else CORTE_SUTIL if hay else 0.0
            t += v["dur"] - solapa
        self.total = t

    # ---------- Lo de encima ----------

    def _id(self, que: str, lista: list[dict]) -> str:
        # Sin acentos ni espacios: el Editor solo guarda ids así.
        que = re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFD", que.lower()).encode("ascii", "ignore").decode())
        n = sum(x["id"].rsplit("-", 1)[0] == que for x in lista) + 1
        return f"{que}-{n}"

    def texto(self, que: str, texto: str, desde: float, hasta: float, x: float, y: float, tam: int, *, fuente: str, color: str,
              plantilla: str = "minimal", fondo: str | None = None, entra: tuple | None = None) -> None:
        anima, anim = entra or ("fade", {"dur": 0.25, "curva": "suave"})
        self.textos.append({"id": self._id(que, self.textos), "texto": texto, "desde": round(max(desde, 0), 2), "hasta": round(hasta, 2),
                            "plantilla": plantilla, "animacion": anima, "anim": anim, "x": round(x, 3), "y": round(y, 3), "escala": 1,
                            "color": color, **({"fondo": fondo} if fondo else {}), "fuente": fuente, "tamano": tam})

    def bloque(self, que: str, rs: list[str], tam: int, x0: float, y0: float, desde: float, hasta: float, *, fuente: str, colores: list[str],
               plantilla: str = "minimal", fondo: str | None = None, entra: tuple | None = None, paso: float = 0.07, salto: float = 1.16,
               centrado: bool = False, sueltos: bool = False) -> float:
        """Unos renglones desde (`x0`, `y0`), su esquina en px (con `centrado`, `x0` es el centro). Devuelve dónde acaban.
        `sueltos`, cada uno en su texto aunque falte sitio."""
        alto = tam * salto
        if self.apretado and len(rs) > 1 and not sueltos:
            mide = max(sellos.medir(r, fuente, tam, plantilla) for r in rs)
            cx = x0 if centrado else x0 + mide / 2
            self.texto(que, "\n".join(rs), desde, hasta, cx / self.ancho, (y0 + alto * len(rs) / 2) / self.alto, tam,
                       fuente=fuente, color=colores[0], plantilla=plantilla, fondo=fondo, entra=entra)
            return y0 + alto * len(rs)
        for k, r in enumerate(rs):
            cx = x0 if centrado else x0 + sellos.medir(r, fuente, tam, plantilla) / 2
            self.texto(que, r, desde + k * paso, hasta, cx / self.ancho, (y0 + alto * (k + 0.5)) / self.alto, tam, fuente=fuente,
                       color=colores[k % len(colores)], plantilla=plantilla, fondo=fondo, entra=entra)
        return y0 + alto * len(rs)

    def imagen(self, que: str, archivo: Path, desde: float, hasta: float, caja: tuple[float, float, float, float], **mas) -> None:
        x0, y0, x1, y1 = caja
        self.imagenes.append({"id": self._id(que, self.imagenes), "src": archivo.relative_to(self.carpeta).as_posix(), "nombre": que,
                              "desde": round(max(desde, 0), 2), "hasta": round(hasta, 2), "x": round((x0 + x1) / 2, 4), "y": round((y0 + y1) / 2, 4),
                              "ancho": round(x1 - x0, 4), "alto": round(y1 - y0, 4), **mas})

    def audio(self, que: str, archivo: Path, en: float, dura: float, volumen: float, *, inicio: float = 0.0, entra: float = 0.02,
              sale: float = 0.05) -> None:
        en = max(en, 0.0)
        self.audios.append({"id": self._id(que, self.audios), "nombre": que, "src": archivo.relative_to(self.carpeta).as_posix(),
                            "inicio": round(inicio, 3), "fin": round(inicio + dura, 3), "en": round(en, 3), "volumen": round(volumen, 3),
                            "silencio": False, "fadeIn": entra, "fadeOut": sale})

    def subtitular(self, doc: dict, en: float, clip: str | None = None, calla: float = 0.0) -> None:
        """Las líneas que hizo `filas` para un trozo, en su segundo de salida. Con `clip`, ancladas a él; antes de `calla`, ninguna."""
        self.sub_estilo = doc.get("subEstilo") or self.sub_estilo
        for s in doc.get("subtitulos") or []:
            if s["inicio"] < calla:
                # De la línea que se está diciendo cuando ya se puede leer, solo lo que falta.
                quedan = [w for w in s.get("palabras") or [] if w["s"] >= calla]
                if not quedan:
                    continue
                s = {**s, "inicio": quedan[0]["s"], "texto": " ".join(w["t"] for w in quedan), "palabras": quedan}
            mueve = lambda ws: [{**w, "s": round(w["s"] + en, 2), "e": round(w["e"] + en, 2)} for w in ws]
            fila = {"id": f"sub-{len(self.subtitulos) + 1}", "inicio": round(s["inicio"] + en, 2), "fin": round(s["fin"] + en, 2), "texto": s["texto"]}
            if s.get("palabras"):
                fila["palabras"] = mueve(s["palabras"])
                if clip:
                    fila["ancla"] = {"clip": clip, "palabras": s["palabras"]}
            self.subtitulos.append(fila)

    def narrar(self, dichas: list[tuple[float, float, str]], en: float, hasta: float, calla: float = 0.0, x: float = 0.5, ya: list[str] | None = None) -> None:
        """Lo que dice quien comenta, frase a frase: en minúsculas y sobre su placa, para que no se confunda con los
        subtítulos del video, que van en mayúsculas y sin ella. Antes de `calla` (mientras se lee el gancho), nada;
        tampoco lo que `ya` está escrito en grande."""
        from momentos import palabras_de

        grande = [f" {' '.join(palabras_de(x))} " for x in ya or []]
        W, H = self.ancho, self.alto
        tam, util = (54, 0.82) if self.vertical else (54, 0.56)
        van, k = [], 0
        for f in frases(" ".join(w for _, _, w in dichas), 13 if self.apretado else 8):
            n = len(f.split())
            van.append((dichas[k][0], f))
            k += n
        for (a, f), b in zip(van, [*(a for a, _ in van[1:]), hasta - en]):
            a, b = max(a + en, calla), b + en - 0.04
            if b - a < 0.5 or any(f" {' '.join(palabras_de(f))} " in g for g in grande):
                continue
            f = f.rstrip(".,;:")
            if self.apretado > 1:
                self.subtitulos.append({"id": f"sub-{len(self.subtitulos) + 1}", "inicio": round(a, 2), "fin": round(b, 2), "texto": f"«{f}»"})
                continue
            rs, letra = sellos.renglones(f, self.sello["texto"], tam, util * W, 2, "etiqueta")
            self.texto("comentado", "\n".join(rs), a, b, x, 0.80 if self.vertical else 0.87, letra, fuente=self.sello["texto"],
                       color="#ffffff", plantilla="etiqueta", fondo=self.sello["panel"][1], entra=("fade", {"dur": 0.12, "curva": "suave"}))

    def quien_habla(self, desde: float, hasta: float) -> None:
        """Arriba, mientras habla quien comenta y no la persona del video."""
        if hasta - desde > 1 and not self.apretado:
            quien = f"{self.fijos['comenta']} {self.firma}" if self.firma else self.fijos["intro"]
            tam = 42 if self.vertical else 44
            self.bloque("quien", [quien], tam, 0.06 * self.ancho, (0.125 if self.vertical else 0.09) * self.alto, desde, hasta,
                        fuente=self.sello["texto"], colores=[self.acento], plantilla="etiqueta", fondo=self.sello["panel"][1], salto=1.5)

    # ---------- Las piezas ----------

    def titular(self, texto: str) -> str:
        """Como escribe el sello lo que va en su letra grande."""
        return texto.upper() if self.sello.get("mayusculas") else texto

    def velo(self, desde_lado: str, desde: float, hasta: float, caja: tuple, fuerza: float = 0.82, entra: float = 0.0) -> None:
        archivo = self.dentro / f"velo-{desde_lado}-{self.forma}.png"
        if not archivo.exists():
            chico = (480, 16) if desde_lado == "izquierda" else (16, 480)
            sellos.velo(archivo, *chico, desde_lado, self.sello["panel"][1], fuerza)
        self.imagen("Sombra", archivo, desde, hasta, caja, fadeOut=0.3, **({"fadeIn": entra} if entra else {}))

    def gancho(self, texto: str, desde: float, hasta: float, caras: list[tuple], sitio: str | None = None, resaltar: str = "") -> str:
        """El gancho en la forma del sello. Entra ya con la imagen, desde el primer cuadro. Devuelve dónde quedó."""
        from momentos import palabras_de

        W, H, V, s = self.ancho, self.alto, self.vertical, self.sello
        tam, util, tope = {"placa": ((84, .80, 3), (76, .50, 2)), "golpe": ((158, .82, 3), (150, .80, 2)),
                           "titular": ((116, .84, 3), (104, .56, 3)), "margen": ((140, .74, 3), (132, .36, 4))}[self.forma][0 if V else 1]
        plantilla = "etiqueta" if self.forma == "placa" else "titulo"
        salto = {"placa": 1.32, "golpe": 1.12, "titular": 1.06, "margen": 1.0}[self.forma]
        # Arriba, bajo los botones de la red; abajo, en vertical sin llegar a ellos y en horizontal hasta donde irían los
        # subtítulos, que esperan.
        techo, piso = (0.125, 0.735) if V else (0.11, 0.92)
        # Si no hay sitio sin tapar una cara, con la letra algo más chica.
        for menos in (1, 0.85, 0.72):
            rs, letra = sellos.renglones(self.titular(texto), s["titulo"], round(tam * menos), util * W, tope, plantilla, resaltar, 2 if resaltar else 1)
            alto = len(rs) * letra * salto / H
            ancho = max(sellos.medir(r, s["titulo"], letra, plantilla) for r in rs) / W
            x0 = 0.5 - ancho / 2 if self.forma == "golpe" else 0.06
            sitios = {"arriba": (x0, techo, x0 + ancho, techo + alto), "abajo": (x0, piso - alto, x0 + ancho, piso)}
            if not V and self.forma == "margen":
                sitios = {"medio": (x0, 0.45 - alto / 2, x0 + ancho, 0.45 + alto / 2), **sitios}
            orden = [sitio] if sitio in sitios else sorted(sitios, key=lambda k: k not in (s["sitio"], "medio"))
            donde, tapa = libre({k: sitios[k] for k in orden}, caras)
            if tapa < 0.02:
                break
        tam = letra
        if tapa >= 0.02:
            self.avisos.append(f"el gancho tapa parte de una cara ({donde}): prueba otro `gancho_sitio`, un gancho más corto o un encuadre con más aire")
        x0, y0, _, y1 = sitios[donde]
        # El velo del lado, solo si no deja una cara a oscuras.
        if self.forma == "margen" and not V and (donde == "medio" or not any(c[0] < 0.45 for c in caras)):
            self.velo("izquierda", desde, hasta, (0, 0, 0.62, 1))
        elif self.forma != "placa":
            self.velo(donde, desde, hasta, (0, 0, 1, y1 + 0.2) if donde == "arriba" else (0, y0 - 0.2, 1, 1))
        # El color va en el renglón con la palabra que importa; sin decirla, en el último.
        marca = set(palabras_de(resaltar))
        fuerte = next((k for k, r in enumerate(rs) if marca & set(palabras_de(r))), len(rs) - 1)
        if self.forma == "placa":
            colores, fondos = ["#0b0d10" if k == fuerte else "#ffffff" for k in range(len(rs))], [self.acento if k == fuerte else "#0b0d10" for k in range(len(rs))]
        else:
            colores, fondos = [self.acento if k == fuerte else s["tinta"] for k in range(len(rs))], [None] * len(rs)
        t = desde
        for k, r in enumerate(rs):
            self.bloque("gancho", [r], tam, 0.5 * W if self.forma == "golpe" else x0 * W, y0 * H + k * tam * salto, t, hasta,
                        fuente=s["titulo"], colores=[colores[k]], plantilla=plantilla, fondo=fondos[k], entra=s["entra"],
                        salto=salto, centrado=self.forma == "golpe")
            t += len(r.split()) * 0.06 if self.forma == "golpe" else 0.07
        if self.forma == "margen":
            barra = self.dentro / "barra.png"
            if not barra.exists():
                sellos.liso(barra, self.acento)
            self.imagen("Filo", barra, desde, hasta, (x0 - 0.026, y0, x0 - 0.026 + 8 / W, y1), fadeOut=0.3)
        return donde

    def credito(self, quien: str, desde: float, hasta: float) -> None:
        """De quién es el video, chico y arriba, mientras empieza a verse."""
        tam = 40 if self.vertical else 42
        self.bloque("credito", [f"{self.fijos['video']}: {quien}"], tam, 0.06 * self.ancho, (0.082 if self.vertical else 0.055) * self.alto,
                    desde, hasta, fuente=self.sello["texto"], colores=["#ffffff"], plantilla="etiqueta", salto=1.5)

    def tarjeta(self, que: str, titulo: str, lineas: list[str], desde: float, hasta: float, caras: list[tuple], *, numero: str = "",
                sitio: str | None = None, ocupa: float = 0.40) -> None:
        """Un panel que entra desde la izquierda sobre la imagen, con su título y sus líneas: el contexto, o un capítulo."""
        W, H, V, s = self.ancho, self.alto, self.vertical, self.sello
        # En horizontal, más estrecha si a su ancho taparía una cara.
        ancho = round((0.84 if V else ocupa) * W)
        aire, tam, chica = (40, 66, 46) if V else (36, 64, 46)
        util = ancho - 2 * aire - 12
        # Si no caben los textos, cada cosa en un renglón: dos juntos en un texto los centra el Editor.
        tope = 1 if self.apretado > 1 else 2
        rs, tam = sellos.renglones(self.titular(titulo), s["titulo"], tam, util, tope, "minimal")
        abajo: list[tuple[list[str], int]] = [sellos.renglones(x, s["texto"], chica, util, tope, "minimal") for x in lineas]
        # Todas las líneas, con la misma letra.
        if (menor := min((t for _, t in abajo), default=chica)) < chica:
            abajo = [(sellos.renglones(x, s["texto"], menor, util, tope, "minimal")[0], menor) for x in lineas]
        cabeza = chica * 1.5 if numero else 0
        alto = round(2 * aire * 0.8 + cabeza + len(rs) * tam * 1.14 + (14 if lineas else 0) + sum(len(r) * t * 1.32 for r, t in abajo))
        w, h, x0 = ancho / W, alto / H, 0.05
        piso, techo = (0.675, 0.125) if V else (0.745, 0.11)
        sitios = {"abajo": (x0, piso - h, x0 + w, piso), "arriba": (x0, techo, x0 + w, techo + h)}
        if not V:
            sitios |= {"abajo-derecha": (0.95 - w, piso - h, 0.95, piso), "arriba-derecha": (0.95 - w, techo, 0.95, techo + h)}
        donde, tapa = libre({sitio: sitios[sitio]} if sitio in sitios else sitios, caras)
        if tapa >= 0.02 and not V and ocupa > 0.33:
            return self.tarjeta(que, titulo, lineas, desde, hasta, caras, numero=numero, sitio=sitio, ocupa=ocupa - 0.04)
        if tapa >= 0.02:
            self.avisos.append(f"{que}: tapa parte de una cara ({donde}); prueba otro `sitio` u otro momento")
        caja = sitios[donde]
        archivo = self.dentro / f"panel-{ancho}x{alto}.png"
        if not archivo.exists():
            sellos.panel(archivo, ancho, alto, s["panel"], self.acento)
        # Entra y sale por su lado. Los textos esperan a que el panel esté en su sitio y se van antes de que se mueva.
        fuera, dura = (-(caja[2] + 0.02) if caja[0] < 0.5 else 1.02 - caja[0]), hasta - desde
        self.imagen(que, archivo, desde, hasta, caja, keyframes=[
            {"t": 0, "x": round(fuera, 4)}, {"t": 0.42, "x": 0, "curva": "suave"},
            {"t": round(dura - 0.34, 3), "x": 0}, {"t": round(dura, 3), "x": round(fuera, 4), "curva": "pausada"}])
        x, y, t0, t1 = caja[0] * W + aire + 12, caja[1] * H + aire * 0.8, desde + 0.3, hasta - 0.32
        entra = ("slide", {"dur": 0.24, "curva": "suave", "direccion": "arriba", "recorrido": 0.45})
        if numero:
            y = self.bloque(que.lower(), [numero], chica, x, y, t0, t1, fuente=s["texto"], colores=[self.acento], entra=entra, salto=1.5)
        y = self.bloque(que.lower(), rs, tam, x, y, t0 + 0.05, t1, fuente=s["titulo"], colores=[s["tinta"]], entra=entra, salto=1.14, sueltos=True) + 14
        for k, (r, t) in enumerate(abajo):
            y = self.bloque(que.lower(), r, t, x, y, t0 + 0.15 + 0.18 * k, t1, fuente=s["texto"], colores=[s["apagada"]], entra=entra, salto=1.32, sueltos=True)

    def comentario(self, frase: str, pregunta: str, desde: float, hasta: float, cambia: float, caras: list[tuple[float, float]], duran: list[float], panel: Path) -> list[list[dict]]:
        """El comentario al final: un panel entra por un lado (arriba en vertical, a la derecha en horizontal) y la imagen,
        que sigue viva, se corre para que la persona quede en lo que se ve. En `cambia` llega la
        pregunta, sola: la frase ya se fue, la luz del panel sube y la imagen da un paso adelante.
        `caras`: dónde está la cara en cada plano. Devuelve cómo se mueve cada uno."""
        W, H, V, s = self.ancho, self.alto, self.vertical, self.sello
        parte, entra_en = PARTE, 0.6
        caja, eje, fuera = ((0, 0, 1, parte), "y", -parte) if V else ((1 - parte, 0, 1, 1), "x", parte)
        self.imagen("Comentario", panel, desde, hasta, caja, keyframes=[{"t": 0, eje: round(fuera, 4)}, {"t": entra_en, eje: 0, "curva": "pausada"}])
        # La luz recorre el panel mientras se lee. Se apaga antes de su borde y nunca sale de él.
        luz = self.dentro / "luz.png"
        if not luz.exists():
            sellos.halo(luz, 360, self.acento, 0.34)
        largo, lado = ("x", (0.05, 0.0, 0.95, parte)) if V else ("y", (1 - parte, 0.15, 1.0, 0.85))
        for a, b, va, fuerza in ((desde + entra_en, cambia if pregunta else hasta, (-0.4, 0.05), 0.55), *([(cambia, hasta, (0.05, -0.2), 1.0)] if pregunta else [])):
            if b - a > 0.8:
                self.imagen("Luz", luz, a, b, lado, opacidad=fuerza, fadeIn=0.35, fadeOut=0.35, keyframes=[
                    {"t": 0, largo: va[0]}, {"t": round(b - a, 3), largo: va[1]}])
        # Lo que se destapa al correr la imagen queda siempre bajo el panel: nunca se corre más que lo que él ocupa.
        corre = [round(min(max((0.60 if V else 0.30) - c[1 if V else 0], 0 if V else -parte), parte if V else 0), 4) for c in caras]
        # Lo escrito, centrado en el panel; en vertical, por debajo de lo que tapa la red.
        x0, util, techo, piso = (0.075 * W, 0.83 * W, 0.10 * H, 0.385 * H) if V else (0.64 * W, 0.32 * W, 0.14 * H, 0.80 * H)
        tam, chica = (118, 44) if V else (96, 46)

        def partida(x: str) -> tuple[list[str], int]:
            # Mejor pocos renglones algo más chicos que una palabra en cada uno.
            for tope in (2, 3, 5):
                rs, t = sellos.renglones(self.titular(x), s["titulo"], tam, util, tope, "minimal")
                if t >= tam * 0.76:
                    break
            return rs, t

        de = [partida(x) if x else ([], tam) for x in (frase, pregunta)]
        letra = min(t for r, t in de if r)
        de = [sellos.renglones(self.titular(x), s["titulo"], letra, util, 4 if V else 6, "minimal") if x else ([], letra) for x in (frase, pregunta)]
        letra, de = min(t for _, t in de), [r for r, _ in de]
        tope = max(techo, (techo + piso - chica * 1.9 - max(map(len, de)) * letra * 1.14) / 2)
        quien = f"{self.fijos['comenta']} {self.firma}" if self.firma else self.fijos["cierre"]
        [quien], chica = sellos.renglones(quien, s["texto"], chica, util, 1, "minimal")
        t = desde + entra_en - 0.2
        entra = ("slide", {"dur": 0.3, "curva": "suave", "direccion": "arriba", "recorrido": 0.5})
        # Con los renglones juntos en un solo texto, que el Editor centra, todo va al centro del panel.
        al_centro = bool(self.apretado)
        x0 += util / 2 if al_centro else 0
        y = self.bloque("comentario", [quien], chica, x0, tope, t, hasta, fuente=s["texto"], colores=[self.acento], entra=entra, salto=1.9, centrado=al_centro)
        for rs, a, b, color in ((de[0], t + 0.12, cambia - 0.3 if pregunta else hasta, s["tinta"]), (de[1], cambia + 0.02, hasta, self.acento if sellos.claro(self.acento) else s["tinta"])):
            if rs:
                self.bloque("comentario", rs, letra, x0, y, a, b, fuente=s["titulo"], colores=[color], entra=entra, salto=1.14, centrado=al_centro)

        def pose(t: float, d: float, escala: float, **mas) -> dict:
            return {"t": round(t, 3), "escala": escala, "x": 0, "y": 0, eje: d, **mas}

        # Además de correrse, se acerca despacio: la imagen nunca se queda quieta detrás de las letras.
        fuera, en = [], desde
        for k, (d, dura) in enumerate(zip(corre, duran)):
            # Con la pregunta, un paso adelante.
            c = cambia - en if pregunta else dura
            antes, paso = 1.04 if c > 0 else 1.09, [pose(c, d, 1.04), pose(c + 0.35, d, 1.09, curva="suave")] if entra_en + 0.3 < c < dura - 0.6 else []
            fuera.append([*([pose(0, 0, 1), pose(entra_en, d, 1.01, curva="pausada")] if k == 0 else [pose(0, d, antes)]), *paso,
                          pose(dura, d, 1.12 if paso or antes > 1.05 else 1.06)])
            en += dura
        return fuera

    def musica(self, archivo: Path, dura: float, tramos: list[tuple[float, float]]) -> None:
        """La música de lado a lado: sube en `tramos` (donde se comenta) y casi no se oye bajo el clip. Se repite si es corta."""
        bordes = sorted({0.0, self.total, *(x for t in tramos for x in t)})
        for a, b in zip(bordes, bordes[1:]):
            if b - a < 0.3:
                continue
            arriba = any(x <= a + 0.01 and b <= y + 0.01 for x, y in tramos)
            t = a
            while b - t > 0.05:
                pos = t % dura
                largo = min(b - t, dura - pos)
                final = t + largo >= self.total - 0.05
                self.audio("Música", archivo, t, largo + (0 if final or pos + largo >= dura - 0.3 else 0.3), 0.17 if arriba else 0.07, inicio=pos,
                           entra=0.3 if t else 0.6, sale=min(1.8, largo * 0.9) if final else 0.3)
                t += largo

    def documento(self, formato: str) -> dict:
        """El `recortes.json`. El `maestro` es la copia que Hermit ya conoce; las demás, fuentes declaradas."""
        clips = {}
        for v in self.videos:
            lleva = v["lleva"]
            clips[v["id"]] = {"desde": 0, "hasta": round(v["dur"], 4), **v["ajuste"],
                              **({"transicion": lleva[0], "transicionDur": lleva[1], **({"transicionParams": lleva[2]} if lleva[2] else {})} if lleva else {})}
        for que, hay, tope in (("subtítulos", self.subtitulos, 200), ("imágenes", self.imagenes, 40)):
            if len(hay) > tope:
                self.avisos.append(f"lleva {len(hay)} {que} y el Editor guarda {tope}: hazlo más corto o con menos clips")
        return {"version": 2, "clips": clips, "orden": [v["id"] for v in self.videos],
                "fuentes": [{"id": v["id"], "ruta": v["archivo"].relative_to(self.carpeta).as_posix(), "tipo": "video"} for v in self.videos if v["id"] != self.maestro],
                "formato": formato, "textos": self.textos, "imagenes": self.imagenes, "audios": self.audios, "subtitulos": self.subtitulos,
                **({"subEstilo": self.sub_estilo} if self.sub_estilo else {})}
