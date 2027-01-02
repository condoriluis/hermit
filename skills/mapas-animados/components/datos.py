"""datos.py — `mapa.json`: los lugares, los territorios, las rutas, los flujos y los frentes de un video, cada uno con su fuente.

`leer(raiz)` lo devuelve normalizado y con todos los errores de una vez. Nada sale en pantalla ni en la voz que no esté
aquí (`respaldo` junta lo que sostiene, para `hechos.py` de video-base). SKILL.md dice cómo se escribe.
"""
import json
import math
import re
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI.parents[1] / "video-base" / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(AQUI))
import pasado  # noqa: E402
from momentos import errores_mojibake  # noqa: E402
from numeros import con_punto  # noqa: E402

# Los que no pueden cruzar tierra. Un `barco` es de su época: desde el año `VAPOR`, uno de vapor y no una nave de vela.
BARCOS = ("barco", "vapor")
VAPOR = 1850
# Con qué se viaja, y cuánto se levanta del recto un tramo sin puntos por medio.
# Cómo se pierde uno de los que viajan juntos: cada cosa se ve distinta.
PIERDE = ("naufraga", "deserta", "arde", "queda")
MEDIOS = {"barco": 1 / 7, "avion": 1 / 5, "tren": 1 / 14, "camion": 1 / 14, "caballo": 1 / 14, "caravana": 1 / 14, "pie": 1 / 14,
          "galera": 1 / 7, "vapor": 1 / 7, "ejercito": 1 / 14, "hueste": 1 / 14}
MESES = {"es-419": "ene feb mar abr may jun jul ago sep oct nov dic".split(), "en": "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()}
CLIOPATRIA = "Cliopatria"
SECCIONES = ("fuentes", "lugares", "territorios", "rutas", "flujos", "frentes", "hechos", "imagenes", "inventado")


def es_numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def fecha(v) -> dict | None:
    """Una fecha: un año (negativo, antes de Cristo), «1916-02» o «1519-09-20». `t` la pone en la línea del tiempo, en años;
    `p` es hasta dónde se sabe (ano, mes, dia)."""
    if isinstance(v, int) and not isinstance(v, bool) and v and -5000 <= v <= 2100:
        return {"t": float(v), "p": "ano", "ano": v}
    m = re.fullmatch(r"(\d{3,4})-(\d{2})(?:-(\d{2}))?", v) if isinstance(v, str) else None
    if not m or not 1 <= int(m[2]) <= 12 or m[3] and not 1 <= int(m[3]) <= 31:
        return None
    a, mes, dia = int(m[1]), int(m[2]), int(m[3] or 0)
    return {"t": a + (mes - 1) / 12 + (dia - 1 if dia else 0) / 372, "p": "dia" if dia else "mes", "ano": a, "mes": mes, "dia": dia}


def ano_dicho(a: int, idioma: str) -> str:
    """Un año, con su era si es de antes de Cristo o de los primeros mil, que solos no se entienden."""
    era = "" if a >= 1000 else (" BC" if a < 0 else " AD") if idioma == "en" else (" a. C." if a < 0 else " d. C.")
    return f"{abs(a)}{era}"


def dicha(f: dict, idioma: str) -> str:
    """Una fecha como se escribe en pantalla."""
    if f["p"] == "ano":
        return ano_dicho(f["ano"], idioma)
    mes = MESES[idioma][f["mes"] - 1]
    if f["p"] == "mes":
        return f"{mes} {f['ano']}"
    return f"{mes} {f['dia']}, {f['ano']}" if idioma == "en" else f"{f['dia']} {mes} {f['ano']}"


def tramo_dicho(a: dict, b: dict, idioma: str) -> str:
    """De cuándo a cuándo, para lo que pasa entre dos fechas: sin días, y lo que comparten se dice una vez."""
    if a["ano"] == b["ano"]:
        # Con una de las dos sabida solo por su año, el año es todo lo que se sabe.
        if "ano" in (a["p"], b["p"]):
            return ano_dicho(a["ano"], idioma)
        de, al = (MESES[idioma][f["mes"] - 1] for f in (a, b))
        return f"{de} {a['ano']}" if de == al else f"{de} – {al} {b['ano']}"
    corta = lambda f: ano_dicho(f["ano"], idioma) if f["p"] == "ano" else f"{MESES[idioma][f['mes'] - 1]} {f['ano']}"
    de, al = corta(a), corta(b)
    if a["p"] == b["p"] == "ano" and (a["ano"] < 0) == (b["ano"] < 0) and b["ano"] < 1000:
        de = str(abs(a["ano"]))
    return f"{de} – {al}"


class _Lector:
    def __init__(self, d: dict):
        self.d, self.errores = d, []

    def mal(self, donde: str, que: str) -> None:
        self.errores.append(f"{donde}: {que}")

    def seccion(self, nombre: str) -> dict:
        v = self.d.get(nombre, {})
        if not isinstance(v, dict):
            self.mal(nombre, "es un objeto, con un id por cada cosa")
            return {}
        for k in v:
            if not re.fullmatch(r"[a-z][a-z0-9_-]*", k):
                self.mal(f"{nombre}.{k}", "el id va en minúsculas, sin espacios ni acentos")
        return {k: x if isinstance(x, dict) else {} for k, x in v.items()}

    def fuente(self, donde: str, v, respaldo: list | None = None) -> list[str]:
        ids = [v] if isinstance(v, str) else v if isinstance(v, list) and v else respaldo or []
        if not ids:
            self.mal(donde, "sin `fuente`: el id de una de `fuentes`")
        for i in ids:
            if i not in self.fuentes:
                self.mal(donde, f"la fuente «{i}» no está en `fuentes`")
        return [i for i in ids if i in self.fuentes]

    def coordenadas(self, donde: str, v) -> tuple[float, float] | None:
        if isinstance(v, list) and len(v) == 2 and all(map(es_numero, v)) and -180 <= v[0] <= 180 and -85 <= v[1] <= 85:
            return float(v[0]), float(v[1])
        self.mal(donde, f"{json.dumps(v, ensure_ascii=False)} no es un punto: va [longitud, latitud], en grados")
        return None

    def nombre(self, donde: str, x: dict) -> str:
        n = x.get("nombre")
        if not isinstance(n, str) or not n.strip():
            self.mal(donde, "sin `nombre`")
            return donde
        return " ".join(n.split())

    def fecha(self, donde: str, v) -> dict | None:
        f = fecha(v)
        if not f:
            self.mal(donde, f"«{v}» no es una fecha: un año (-500, 1821), \"1916-02\" o \"1519-09-20\"")
        return f

    def lugar(self, donde: str, v) -> str | None:
        if v in self.lugares:
            return v
        self.mal(donde, f"el lugar «{v}» no está en `lugares`")
        return None

    # ---- Cada sección.

    def todo(self) -> dict:
        for k in self.d:
            if k not in SECCIONES:
                self.mal("mapa.json", f"«{k}» no es una sección: {', '.join(SECCIONES)}")
        self.fuentes = {}
        for k, x in self.seccion("fuentes").items():
            n = self.nombre(f"fuentes.{k}", x)
            url = str(x.get("url") or "")
            if not re.match(r"https?://\S+\.\S+", url) and not str(x.get("referencia") or "").strip():
                self.mal(f"fuentes.{k}", "sin `url` (o `referencia`, si es un libro: título, editorial y página)")
            self.fuentes[k] = {"nombre": n, "url": url, "referencia": str(x.get("referencia") or ""), "fecha": str(x.get("fecha") or "")}
        self.lugares = {}
        for k, x in self.seccion("lugares").items():
            q = f"lugares.{k}"
            p = self.coordenadas(q, [x.get("lon"), x.get("lat")])
            zona = pasado.en_disputa(*p) if p else None
            self.lugares[k] = {"id": k, "nombre": self.nombre(q, x), "p": p or (0.0, 0.0), "fuente": self.fuente(q, x.get("fuente")), "disputa": zona}
        return {"fuentes": self.fuentes, "lugares": self.lugares, "territorios": self.territorios(), "rutas": self.rutas(), "flujos": self.flujos(),
                "frentes": self.frentes(), "hechos": self.hechos(), "imagenes": self.imagenes(), "inventado": self.d.get("inventado") is True}

    def forma(self, q: str, e: dict, ano: int | None) -> list | None:
        if e.get("forma") is not None:
            v = e["forma"]
            anillos = v if isinstance(v, list) and v and isinstance(v[0], list) and v[0] and isinstance(v[0][0], list) else [v]
            fuera = []
            for r in anillos:
                ps = [self.coordenadas(q, p) for p in r] if isinstance(r, list) else []
                if len(ps) < 3:
                    self.mal(q, "una `forma` lleva tres puntos o más")
                elif all(ps):
                    fuera.append([ps])
            return fuera or None
        if e.get("paises") is not None:
            v = e["paises"]
            raros = [c for c in v if c not in pasado.codigos()] if isinstance(v, list) and v else [v]
            if raros:
                self.mal(q, f"{raros[0]!r} no es un país de hoy: `paises` lleva códigos de dos letras ([\"BO\", \"PE\"])")
                return None
            return pasado.hoy(v)
        if isinstance(e.get("de"), list):
            # El mismo Estado con dos nombres (Roma república e imperio): sigue uno donde acaba el otro.
            if ano is not None or not e["de"]:
                self.mal(q, "`de` lleva varios nombres solo en un territorio sin `etapas`")
                return None
            return None if any(self.forma(q, {"de": n}, None) is None for n in e["de"]) else []
        n = e.get("de")
        if n not in pasado.nombres():
            partes = [w for w in re.findall(r"\w+", str(n or "")) if len(w) > 3]
            cerca = [x for w in partes for x, _, _ in pasado.busca(w)][:5]
            self.mal(q, f"«{n}» no está en las fronteras del pasado" + (f": ¿{', '.join(cerca)}?" if cerca else ". Búscalo en inglés con components/pasado.py, o dibuja su `forma`"))
            return None
        if ano is None:
            return []
        hay = pasado.etapas(n, ano, ano)
        if not hay:
            _, a, b = next(x for x in pasado.busca(n) if x[0] == n)
            self.mal(q, f"«{n}» no tiene fronteras en {ano}: las hay de {a} a {b}, con huecos")
            return None
        return hay[0][1]

    def territorios(self) -> dict:
        fuera = {}
        for k, x in self.seccion("territorios").items():
            q = f"territorios.{k}"
            t = {"id": k, "nombre": self.nombre(q, x), "de": x.get("de"), "etapas": [], "area": None, "salta": []}
            suya = x.get("fuente")
            t["fuente"] = self.fuente(q, suya) if suya or not x.get("etapas") else []
            if x.get("area") is not None:
                a = x["area"]
                if not isinstance(a, dict) or not es_numero(a.get("km2")) or a["km2"] <= 0:
                    self.mal(q, "`area` lleva `km2` y su `fuente`")
                else:
                    t["area"] = {"km2": a["km2"], "fuente": self.fuente(f"{q}.area", a.get("fuente"), t["fuente"])}
            if x.get("salta") is not None:
                hay = [a for a, _ in pasado.etapas(t["de"], -9999, 9999)] if self.forma(q, x, None) is not None and t["de"] and not x.get("etapas") else []
                malos = [a for a in x["salta"] if a not in hay] if isinstance(x["salta"], list) else [x["salta"]]
                if malos:
                    self.mal(q, f"`salta` lleva años en que cambia la forma de `de`, y {malos[0]!r} no lo es" + (f": son {', '.join(map(str, hay))}" if hay else ""))
                else:
                    t["salta"] = x["salta"]
            es = x.get("etapas")
            if es is None:
                if self.forma(q, x, None) is None:
                    pass
                elif x.get("de") is None:
                    t["etapas"].append({"ano": None, "forma": self.forma(q, x, None), "fuente": t["fuente"], **self.clase(x)})
                    t["de"] = None
            elif not isinstance(es, list) or not es:
                self.mal(q, "`etapas` es una lista: [{\"ano\": 1821, \"de\": …, \"fuente\": …}]")
            else:
                t["de"] = None
                for i, e in enumerate(es):
                    qe = f"{q}, etapa {i + 1}"
                    if not isinstance(e, dict) or fecha(e.get("ano")) is None or not isinstance(e.get("ano"), int):
                        self.mal(qe, "lleva `ano`, un año entero (negativo, antes de Cristo)")
                        continue
                    if t["etapas"] and e["ano"] <= t["etapas"][-1]["ano"]:
                        self.mal(qe, f"{e['ano']} va antes que la etapa anterior: en orden de fecha")
                    if (f := self.forma(qe, e, e["ano"])) is not None:
                        t["etapas"].append({"ano": e["ano"], "forma": f, "fuente": self.fuente(qe, e.get("fuente"), t["fuente"]), **self.clase(e)})
            fuera[k] = t
        return fuera

    @staticmethod
    def clase(e: dict) -> dict:
        """De dónde sale una forma: de Cliopatria, de los países de hoy, o dibujada desde una fuente (y entonces es aproximada)."""
        return {"clio": "de" in e and "forma" not in e and "paises" not in e, "aproximada": "forma" in e or "paises" not in e or e.get("aproximada") is True}

    def rutas(self) -> dict:
        fuera = {}
        for k, x in self.seccion("rutas").items():
            q = f"rutas.{k}"
            medio = x.get("medio")
            if medio not in MEDIOS:
                self.mal(q, f"`medio` es con qué se viaja: {', '.join(MEDIOS)}")
                medio = "pie"
            paradas = []
            ps = x.get("paradas")
            for i, p in enumerate(ps if isinstance(ps, list) else []):
                p = {"lugar": p} if isinstance(p, str) else p if isinstance(p, dict) else {}
                qp = f"{q}, parada {i + 1}"
                f = self.fecha(qp, p["fecha"]) if p.get("fecha") is not None else None
                previa = next((o["fecha"] for o in reversed(paradas) if o["fecha"]), None)
                if f and previa and f["t"] < previa["t"]:
                    self.mal(qp, "su fecha es anterior a la de la parada de antes")
                por = [c for v in p.get("por") or [] if (c := self.coordenadas(qp, v))]
                if (lugar := self.lugar(qp, p.get("lugar"))) is not None:
                    paradas.append({"lugar": lugar, "fecha": f, "por": por, "quedan": p.get("quedan"), "pierde": p.get("pierde")})
            if len(paradas) < 2:
                self.mal(q, "`paradas` lleva dos lugares o más, en orden")
            anos = [p["fecha"]["ano"] for p in paradas if p["fecha"]]
            if medio == "barco" and anos and anos[-1] >= VAPOR:
                medio = "vapor"
            van = x.get("van", 1)
            if not isinstance(van, int) or isinstance(van, bool) or not 1 <= van <= 9:
                self.mal(q, "`van` es cuántos viajan juntos, de 1 a 9")
                van = 1
            va = van
            for i, p in enumerate(paradas):
                n = va if p["quedan"] is None else p["quedan"]
                if not isinstance(n, int) or isinstance(n, bool) or not 1 <= n <= va:
                    self.mal(f"{q}, parada {i + 1}", f"`quedan` es cuántos siguen desde ahí: de 1 a {va}, los que venían")
                    n = va
                if n < va and p["pierde"] not in PIERDE:
                    self.mal(f"{q}, parada {i + 1}", f"si quedan menos, `pierde` dice cómo se perdió, según la fuente: {', '.join(PIERDE)}")
                    p["pierde"] = "queda"
                p["quedan"] = va = n
            fuera[k] = {"id": k, "nombre": self.nombre(q, x), "medio": medio, "van": van, "paradas": paradas, "fuente": self.fuente(q, x.get("fuente"))}
        return fuera

    def flujos(self) -> dict:
        fuera = {}
        for k, x in self.seccion("flujos").items():
            q = f"flujos.{k}"
            if not str(x.get("unidad") or "").strip():
                self.mal(q, "sin `unidad`")
            tramos = []
            for i, t in enumerate(x.get("tramos") if isinstance(x.get("tramos"), list) else []):
                qt = f"{q}, tramo {i + 1}"
                t = t if isinstance(t, dict) else {}
                a, b = self.lugar(qt, t.get("de")), self.lugar(qt, t.get("a"))
                if not es_numero(t.get("valor")) or t["valor"] <= 0:
                    self.mal(qt, "`valor` es un número mayor que cero")
                elif a and b and a != b:
                    tramos.append({"de": a, "a": b, "valor": t["valor"], "por": [c for v in t.get("por") or [] if (c := self.coordenadas(qt, v))]})
                elif a and a == b:
                    self.mal(qt, "sale y llega al mismo lugar")
            if not tramos:
                self.mal(q, "sin `tramos`: [{\"de\": lugar, \"a\": lugar, \"valor\": número}]")
            f = self.fecha(q, x["fecha"]) if isinstance(x.get("fecha"), int) else None
            if not f and not str(x.get("fecha") or "").strip():
                self.mal(q, "sin `fecha`: un año, o un periodo («1550 a 1650»)")
            fuera[k] = {"id": k, "nombre": self.nombre(q, x), "unidad": str(x.get("unidad") or "").strip(), "fecha": x.get("fecha"), "tramos": tramos,
                        "fuente": self.fuente(q, x.get("fuente"))}
        return fuera

    def frentes(self) -> dict:
        fuera = {}
        for k, x in self.seccion("frentes").items():
            q = f"frentes.{k}"
            bandos = []
            for i, b in enumerate(x.get("bandos") if isinstance(x.get("bandos"), list) else []):
                b = b if isinstance(b, dict) else {}
                p = self.coordenadas(f"{q}, bando {i + 1}, `en`", b.get("en"))
                bandos.append({"nombre": self.nombre(f"{q}, bando {i + 1}", b), "en": p or (0.0, 0.0)})
            if len(bandos) != 2:
                self.mal(q, "`bandos` son dos: [{\"nombre\", \"en\": [lon, lat]}], con un punto de su lado del frente")
            lineas = []
            for i, l in enumerate(x.get("lineas") if isinstance(x.get("lineas"), list) else []):
                ql = f"{q}, línea {i + 1}"
                l = l if isinstance(l, dict) else {}
                f = self.fecha(ql, l.get("fecha"))
                ps = [c for v in l.get("puntos") or [] if (c := self.coordenadas(ql, v))]
                if len(ps) < 2:
                    self.mal(ql, "`puntos` lleva dos o más, de una punta del frente a la otra")
                elif f:
                    if lineas and f["t"] <= lineas[-1]["fecha"]["t"]:
                        self.mal(ql, "las líneas van en orden de fecha")
                    lineas.append({"fecha": f, "puntos": ps})
            if not lineas:
                self.mal(q, "sin `lineas`: [{\"fecha\", \"puntos\": [[lon, lat], …]}]")
            if not isinstance(x.get("muro", False), bool):
                self.mal(q, "`muro` es true si la línea fue un muro de verdad: se levanta en el mapa")
            batallas = [b for v in x.get("batallas") or [] if (b := self.lugar(f"{q}, batallas", v))]
            fuera[k] = {"id": k, "nombre": self.nombre(q, x), "bandos": bandos, "lineas": lineas, "muro": x.get("muro") is True, "batallas": batallas, "fuente": self.fuente(q, x.get("fuente"))}
        return fuera

    def hechos(self) -> dict:
        fuera = {}
        v = self.d.get("hechos", [])
        for i, h in enumerate(v if isinstance(v, list) else []):
            h = h if isinstance(h, dict) else {}
            q = f"hechos, {h.get('id') or i + 1}"
            if not str(h.get("dato") or "").strip():
                self.mal(q, "sin `dato`: lo que pasó, con sus fechas y sus cifras")
            if not h.get("id") or h["id"] in fuera:
                self.mal(q, "cada hecho lleva su propio `id` (h1, h2…)")
            fuera[str(h.get("id") or i)] = {"dato": str(h.get("dato") or ""), "fuente": self.fuente(q, h.get("fuente"))}
        if not fuera:
            self.mal("hechos", "vacío: cada cosa que cuenta el guion va aquí con su fuente")
        return fuera

    def imagenes(self) -> dict:
        v = self.d.get("imagenes", {})
        if not isinstance(v, dict) or not all(isinstance(x, str) and x.strip() for x in v.values()):
            self.mal("imagenes", "lleva de cada archivo del proyecto de quién es y con qué licencia: {\"fuentes/imagenes/x.jpg\": \"Archivo…, dominio público, https://…\"}")
            return {}
        return {k.replace("\\", "/"): x.strip() for k, x in v.items()}


def leer(raiz: Path) -> tuple[dict, list[str]]:
    archivo = Path(raiz) / "mapa.json"
    if not archivo.exists():
        return {}, ["falta: los lugares, los territorios y los hechos, cada uno con su fuente. Es lo primero que se hace"]
    try:
        d = con_punto(json.loads(archivo.read_text(encoding="utf-8-sig")))
    except ValueError as e:
        return {}, [f"no es un JSON válido: {e}"]
    if not isinstance(d, dict):
        return {}, ["es un objeto con `fuentes`, `lugares`, `hechos`…"]
    l = _Lector(d)
    return l.todo(), errores_mojibake(d, "mapa.json") + l.errores


def etapas_de(t: dict, desde: int | None, hasta: int | None) -> list[dict]:
    """Las formas de un territorio entre dos años, de la que tenía al empezar a la que tiene al acabar."""
    if t["de"]:
        van = pasado.etapas(t["de"], desde, hasta)
        if t["salta"] and van:
            # Sin las formas que otra fuente desmiente: se queda la anterior. La primera de `van` lleva `desde`, no su año.
            todas = pasado.etapas(t["de"], -9999, hasta)
            buenas = [(a, f) for a, f in todas if a not in t["salta"]]
            antes = [(desde, f) for a, f in buenas if a <= desde][-1:] if van[0][0] == desde else []
            van = antes + [(a, f) for a, f in buenas if a > desde or not antes and a >= van[0][0]]
        return [{"ano": a, "forma": f, "fuente": t["fuente"], "clio": True, "aproximada": True} for a, f in van]
    es = t["etapas"]
    if not es or es[0]["ano"] is None:
        return es
    desde, hasta = es[0]["ano"] if desde is None else desde, es[-1]["ano"] if hasta is None else hasta
    antes = [e for e in es if e["ano"] <= desde][-1:]
    return [{**e, "ano": max(e["ano"], desde)} for e in antes] + [e for e in es if desde < e["ano"] <= hasta]


def extremos(t: dict) -> tuple[int, int] | None:
    """El primer y el último año con fronteras de un territorio; None si no tiene fecha (los países de hoy)."""
    if t["de"]:
        suyos = [(a, b) for q in pasado.lista(t["de"]) for n, a, b in pasado.busca(q) if n == q]
        return (min(a for a, _ in suyos), max(b for _, b in suyos)) if suyos else None
    return (t["etapas"][0]["ano"], t["etapas"][-1]["ano"]) if t["etapas"] and t["etapas"][0]["ano"] is not None else None


def respaldo(m: dict) -> dict:
    """Todo lo que un texto puede decir con números: ver `hechos.revisar_datos`."""
    valores, anos, lapsos, meses = [], set(), set(), set()

    def fechas(fs: list) -> None:
        ts = [f["ano"] for f in fs if f]
        anos.update(ts)
        # No hubo año cero: de 27 a. C. a 14 d. C. van 40.
        lapsos.update(b - a - (1 if a < 0 < b else 0) for a in ts for b in ts if b > a)
        valores.extend(f["dia"] for f in fs if f and f.get("dia"))
        meses.update(MESES["es-419"][f["mes"] - 1] for f in fs if f and f.get("mes"))

    for t in m["territorios"].values():
        fechas([{"ano": e["ano"]} for e in t["etapas"] if e["ano"] is not None])
        if t["area"]:
            valores.append(t["area"]["km2"])
    for r in m["rutas"].values():
        fechas([p["fecha"] for p in r["paradas"]])
        valores.append(len(r["paradas"]))
        valores += [r["van"], *(p["quedan"] for p in r["paradas"])] if r["van"] > 1 else []
    for f in m["frentes"].values():
        fechas([l["fecha"] for l in f["lineas"]])
    for f in m["flujos"].values():
        valores += [t["valor"] for t in f["tramos"]] + [sum(t["valor"] for t in f["tramos"])]
        if isinstance(f["fecha"], int):
            anos.add(f["fecha"])
    textos = [h["dato"] for h in m["hechos"].values()] + [f"{f['unidad']} {f['fecha']}" for f in m["flujos"].values()]
    textos += [x["nombre"] for s in ("lugares", "territorios", "rutas", "flujos", "frentes") for x in m[s].values()]
    return {"textos": textos, "valores": valores, "anos": anos, "lapsos": lapsos, "meses": meses}
