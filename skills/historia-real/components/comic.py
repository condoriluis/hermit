"""comic.py — el director del aspecto cómic: de los planos de `momentos.json` a lo que dibuja `Comic.tsx`.

    d = Direccion(datos, dibujos, palabras, entran, total, formato)
    d.errores, d.avisos     # lo que se vería mal, antes de gastar voz y render
    d.doc                   # `comic` de edicion.json, con las medidas en px y los tiempos en cuadros

`palabras` son las que se dicen, [(inicio, fin, texto)]; `entran`, en cuál empieza cada plano. Todo lo que pasa se ata a una
palabra (`cuando`), así que con la voz de verdad se mueve solo. Lo que el agente no dice lo pone el estilo: el sitio y el tamaño
según el tipo de plano, un movimiento de cámara distinto del de antes, el paso de un plano a otro y cómo respira cada cosa.
COMIC.md dice cómo se escribe; aquí no hay nada de ninguna historia.
"""
import json
import math
import re
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI.parents[1] / "video-base" / "scripts"))  # al final: esto lo importa hacer.py
sys.path.append(str(AQUI))
import comic_letras as letras  # noqa: E402
from comic_dibujos import Dibujos, es_punto, textura  # noqa: E402
from comic_letras import Falla  # noqa: E402
from momentos import busca, palabras_de  # noqa: E402

FPS, REF, TAN = 30, 5.0, math.tan(math.radians(20))
FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}

# ---------- lo que se puede pedir ----------
PLANOS = ("detalle", "primer", "medio", "entero", "general")
# De dónde a dónde va la cámara en el plano, en px del cuadro vertical: x, y, cuánto se acerca (1 es quieta), giro y guiñada en radianes.
CAMARAS = {
    "acerca": ((-50, 0, 1.0, .01, .025), (50, -40, 1.17, -.015, -.025)),
    "aleja": ((40, 30, 1.18, -.015, -.02), (-30, 0, 1.0, .005, .02)),
    "derecha": ((-130, 0, 1.03, .008, .03), (130, -10, 1.08, -.008, -.03)),
    "izquierda": ((130, 0, 1.03, -.008, -.03), (-130, -10, 1.08, .008, .03)),
    "sube": ((-20, 130, 1.04, .01, 0), (20, -120, 1.08, -.005, 0)),
    "baja": ((20, -130, 1.04, -.01, 0), (-20, 110, 1.08, .005, 0)),
    "orbita": ((-110, -20, 1.0, -.02, .035), (110, 20, 1.1, .02, -.035)),
    "cae": ((0, -60, 1.03, .03, 0), (0, 90, 1.06, -.06, 0)),
    "quieta": ((-14, 0, 1.0, 0, .006), (14, -8, 1.03, 0, -.006)),
}
CICLO_CAMARA = {"detalle": ("acerca", "derecha", "aleja"), "primer": ("acerca", "izquierda", "aleja"), "medio": ("acerca", "derecha", "sube", "izquierda"),
                "entero": ("aleja", "izquierda", "acerca", "derecha"), "general": ("derecha", "aleja", "sube", "orbita")}
# El paso de un plano al siguiente: cuántos cuadros antes del corte empieza y cuántos después acaba.
PASOS = {"corte": (0, 0), "barrido": (6, 7), "nube": (7, 9), "rompe": (6, 9), "puntos": (5, 5), "tapa": (9, 8), "pagina": (7, 6)}
CICLO_PASO = ("barrido", "pagina", "puntos", "nube")
HACIA = {"izquierda": (-1, 0), "derecha": (1, 0), "arriba": (0, -1), "abajo": (0, 1)}
VIVE = ("quieto", "respira", "flota", "cuelga", "camina", "cabalga", "vibra", "tiembla", "mece", "ondea", "multitud", "helice")
REACCIONA = ("tiron", "salto", "encoge", "sacude", "tose", "asiente")
CURVAS = ("recta", "suave", "entra", "sale", "rebota", "corte")
ANIMOS = ("silueta", "frio", "noche", "recuerdo", "alarma", "calor", "veneno")
FLASHES, LINEAS = ("rojo", "ambar", "crema", "azul"), ("tinta", "crema", "rojo")
PAPELES = [[f"papel{i}", 40] for i in range(5)]
# Lo que llueve: sus formas con su ancho en px, cuántas, hacia dónde va en px por cuadro.
LLUEVE = {"papeles": (PAPELES, 26, (0, 12)), "monedas": ([["moneda", 58]] * 3 + [["papel1", 40]], 26, (0, 11)), "telas": ([["seda", 56]], 9, (1, 7)),
          "hojas": ([[f"hoja{i}", 62] for i in range(3)], 18, (4, 7)), "lluvia": ([["gota", 7]], 90, (-9, 62)), "nieve": ([["copo", 20]], 70, (-2, 6)),
          "brasas": ([["brasa", 20]], 34, (2, -7)), "motas": ([["mota", 14]], 26, (.4, .9)), "ceniza": ([["papel3", 20]], 30, (-2, 5))}
# Lo que salta o sale, con su ancho en px.
SUELTO = {"teja": 92, "ladrillo": 90, "astilla": 130, "piedra": 96, "moneda": 74, "seda": 80, "chispa": 34, "hoja": 70, "papel": 46, "polvo": 120, "vapor": 120, "humo": 120}
NUBES = ("vapor", "humo", "polvo")
EFECTOS = {"bocanadas", "salta", "polvareda", "chispazo", "velocidad"}
CLIMA = {*LLUEVE, "aves", "haces", "halo", "niebla", "nubes"}
LEJOS = {"fondo": 14.0, "objeto": 6.0, "personaje": 5.0, "nave": 5.0, "gente": 3.0, "frente": 3.0}

# ---------- hasta dónde ----------
NITIDO = 4.0          # px de pantalla por px del dibujo: más, y el trazo se ve blando
NITIDO_CERCA = 2.6    # en un `primer` o un `detalle`, el personaje: la cara se mira de cerca, y quieta
PIEZA = .3            # lo más que mide en pantalla una pieza suelta que vuela, del lado corto del cuadro: también lo frena Comic.tsx
SIN_NADA = 2.6        # segundos sin que pase nada nuevo en pantalla
CHICO = {"detalle": .5, "primer": .5, "medio": .42, "entero": .3, "general": .1}  # el alto del protagonista, de 0 a 1 del cuadro

LAMINA = {"id", "dibujo", "es", "en", "ancla", "alto", "ancho", "lejos", "gira", "voltea", "vive", "reacciona", "articula", "va", "desde", "hasta", "sobre",
          "corre", "rodea", "dobla", "alfa"}
PLANO = {"palabra", "vez", "hecho", "plano", "camara", "fondo", "capas", "clima", "efectos", "golpes", "letras", "animo", "vinetas", "entra", "silencio", "acepta"}
ACEPTA = ("blando", "lento", "chico")


def es_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def lista(v) -> list:
    return [] if v is None else v if isinstance(v, list) else [v]


def curva(como: str, x: float) -> float:
    x = min(1, max(0, x))
    return {"recta": x, "suave": x * x * (3 - 2 * x), "entra": x * x, "sale": 1 - (1 - x) ** 3, "corte": float(x > 0),
            "rebota": 0 if x <= 0 else 1 if x >= 1 else 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2}[como]


class Direccion:
    def __init__(self, datos: dict, dibujos: Dibujos, palabras: list[tuple[float, float, str]], entran: list[int], total: float, formato: str):
        self.W, self.H = FORMATOS[formato]
        self.formato, self.dib, self.datos = formato, dibujos, datos
        self.errores: list[str] = list(dibujos.errores)
        self.avisos: list[str] = []
        self.total = max(1, round(total * FPS))
        self.palabras = palabras
        self.normal = [" ".join(palabras_de(t)) for _, _, t in palabras]
        self.usados: dict[str, float] = {}
        self.vistos: dict[int, dict] = {}
        self.clips: list[dict] = []     # las letras, para `comic_letras`
        self.sonidos: list[tuple[float, str, float]] = []
        self.pantalla: list[dict] = []  # lo que va en letras, para `hechos`
        self.grandes: list[tuple[float, float]] = []  # lo que ya se lee en grande: sin subtítulo
        self.callada: list[tuple[float, float]] = []  # sin música
        crudos = datos.get("momentos") or []
        # Un plano entra tres cuadros antes de su primera palabra: el corte se adelanta a la voz.
        ini = [0] + [max(1, round(palabras[i][0] * FPS) - 3) for i in entran[1:]]
        self.tramos = list(zip(ini, [*ini[1:], self.total]))
        self.entran = [*entran, len(palabras)]
        self.planos = [self._del_formato(m) for m in crudos]
        hechos = []
        if not self.errores:
            for k, m in enumerate(self.planos):
                self.k, self.m = k, m
                self.que = f"plano {k + 1} («{crudos[k].get('palabra', '')}»)"
                self.f0, self.f1 = self.tramos[k]
                self.pasa = [self.f0]
                try:
                    hechos.append(self._plano(m))
                except Falla as e:
                    self._mal(str(e))
        self.doc = {"planos": hechos, "medidas": {}, "papel": "#fff0d0", "orilla": .62}
        if not self.errores:
            self._seguidos()

    # ---------- ayudas ----------
    def _mal(self, texto: str) -> None:
        self.errores.append(f"{self.que}: {texto}")

    def _del_formato(self, m: dict) -> dict:
        """Lo que un plano cambia en el otro formato va en su clave: `"horizontal": {"capas": […]}`."""
        suyo = m.get(self.formato)
        return {k: v for k, v in {**m, **(suyo if isinstance(suyo, dict) else {})}.items() if k not in FORMATOS}

    def _claves(self, d: dict, van: set, que: str) -> None:
        if sobran := set(d) - van:
            self._mal(f"{que} no lleva {', '.join(sorted(sobran))} (lleva {', '.join(sorted(van))})")

    def _uno(self, v, van, que: str):
        if v not in van:
            raise Falla(f"{que} «{v}»: va {', '.join(van)}")
        return v

    def cuando(self, v, si_no: float) -> int:
        """El cuadro de un `cuando`: una palabra del plano («gas», «gas+0.2»), segundos desde que entra el plano, «inicio» o «fin»."""
        if v is None:
            return round(si_no)
        if es_num(v):
            return round(self.f0 + v * FPS)
        m = re.fullmatch(r"\s*(.+?)\s*([+-]\s*\d+(?:\.\d+)?)?\s*", str(v))
        palabra, mas = m[1], float((m[2] or "0").replace(" ", "")) * FPS
        if palabra in ("inicio", "fin"):
            return round((self.f0 if palabra == "inicio" else self.f1) + mas)
        a, b = self.entran[self.k], self.entran[self.k + 1]
        i = busca(self.normal[a:b], palabra)
        if i < 0:
            raise Falla(f"`cuando` «{v}»: en este plano se dice «{' '.join(t for _, _, t in self.palabras[a:b])}»")
        return round(self.palabras[a + i][0] * FPS + mas)

    def _tramo(self, d: dict, antes: float | None = None, luego: float | None = None) -> tuple[int, int]:
        a = self.cuando(d.get("desde", d.get("cuando")), self.f0 if antes is None else antes)
        return a, max(a + 1, self.cuando(d.get("hasta"), self.f1 if luego is None else luego))

    def px(self, v, que: str = "`en`") -> list[float]:
        if not es_punto(v):
            raise Falla(f"{que} es [x, y], de 0 a 1 del cuadro (puede salirse un poco)")
        return [v[0] * self.W, v[1] * self.H]

    def punto(self, v, que: str = "`en`"):
        """Un sitio del cuadro, [x, y], o de una lámina: «bote.proa» o {"capa": "bote", "punto": [x, y]}."""
        if isinstance(v, str):
            capa, _, p = v.partition(".")
            v = {"capa": capa, "punto": p or "centro"}
        if isinstance(v, dict):
            c = self.puestas.get(v.get("capa"))
            if not c:
                raise Falla(f"{que}: no hay una capa «{v.get('capa')}» en este plano (hay {', '.join(self.puestas)})")
            return {"capa": v["capa"], "p": self._en_dibujo(c["dibujo"], v.get("punto", "centro"), que)}
        return self.px(v, que)

    def _en_dibujo(self, dibujo: str, p, que: str) -> list[float]:
        x0, y0, x1, y1 = self.dib.caja(dibujo)
        fijos = {"centro": (.5, .5), "arriba": (.5, 0), "abajo": (.5, 1), "izquierda": (0, .5), "derecha": (1, .5)}
        if isinstance(p, str) and p in fijos and not self.dib.tiene(dibujo, p):
            return [x0 + (x1 - x0) * fijos[p][0], y0 + (y1 - y0) * fijos[p][1]]
        if isinstance(p, str) and not self.dib.tiene(dibujo, p):
            raise Falla(f"{que}: el dibujo «{dibujo}» no tiene el punto «{p}»: añádelo a sus `puntos` en dibujos.json")
        if not isinstance(p, str) and not es_punto(p):
            raise Falla(f"{que}: un punto es su nombre o [x, y] de 0 a 1 del dibujo")
        return [round(x, 1) for x in self.dib.punto(dibujo, p)]

    # ---------- un plano ----------
    def _plano(self, m: dict) -> dict:
        self._claves(m, PLANO, "un plano")
        tipo = self._uno(m.get("plano", "medio"), PLANOS, "`plano`")
        self.acepta = {self._uno(a, ACEPTA, "`acepta`") for a in lista(m.get("acepta"))}
        self.puestas: dict[str, dict] = {}
        capas = []
        if fondo := m.get("fondo"):
            fondo = {"dibujo": fondo} if isinstance(fondo, str) else dict(fondo)
            capas.append(self._lamina({"id": "fondo", "es": "fondo", **fondo}, tipo))
        else:
            self._mal("falta `fondo`, el dibujo de detrás")
        for c in lista(m.get("capas")):
            capas.append(self._lamina({"dibujo": c} if isinstance(c, str) else c, tipo))
        if not lista(m.get("capas")) and tipo not in ("general", "detalle"):
            self._mal("no lleva a nadie: pon `capas`, o `\"plano\": \"general\"` si es un paisaje")
        efectos = [e for c in lista(m.get("clima")) for e in self._clima(c, capas)]
        efectos += [self._efecto(e) for e in lista(m.get("efectos"))]
        if not efectos:
            # Ni el plano más sencillo se queda quieto: un poco de polvo en la luz.
            efectos = self._clima("motas", capas)
        golpes = [self._golpe(g) for g in lista(m.get("golpes"))]
        animos = [self._animo(a) for a in lista(m.get("animo"))]
        camara = self._camara(m.get("camara"), tipo)
        vinetas = self._vinetas(m["vinetas"]) if m.get("vinetas") else None
        self._letras(lista(m.get("letras")), golpes)
        for s in lista(m.get("silencio")):
            a, b = self._tramo(s if isinstance(s, dict) else {})
            self.callada.append((a / FPS, b / FPS))
        plano = {"f0": self.f0, "f1": self.f1, "camara": camara, "capas": capas, "efectos": efectos, "golpes": golpes, "animos": animos,
                 "entra": self._entra(m.get("entra"))}
        if vinetas:
            plano["vinetas"] = vinetas
        self.vistos[self.k] = self.puestas
        self._cubre(capas, camara)
        self._vuelan(efectos, capas, camara)
        self._tapan(capas, camara)
        self._se_ve(tipo, capas, camara)
        self._pasa_algo()
        return plano

    def _lamina(self, c: dict, tipo: str) -> dict:
        if not isinstance(c, dict) or not isinstance(c.get("dibujo"), str):
            raise Falla('cada capa es {"dibujo": "<nombre en dibujos.json>", …}')
        dibujo, es = c["dibujo"], c.get("es")
        base, _, pieza = dibujo.partition("#")
        if base not in self.dib.dibujos or (pieza and pieza not in (self.dib.dibujos[base].get("piezas") or {})):
            raise Falla(f"el dibujo «{dibujo}» no está en dibujos.json")
        es = es or ("gente" if "gente" in base else "frente" if "frente" in base else "personaje" if self.dib.dibujos[base].get("personajes") and not pieza else "objeto")
        self._uno(es, LEJOS, "`es`")
        quien = c.get("id") or (pieza or base)
        if quien in self.puestas:
            raise Falla(f"hay dos capas «{quien}»: ponles un `id` distinto")
        self._claves(c, LAMINA, f"la capa «{quien}»")
        self.puestas[quien] = {"dibujo": dibujo, "es": es}
        x0, y0, x1, y1 = self.dib.caja(dibujo)
        bw, bh = x1 - x0, y1 - y0
        sitio = self._sitio(es, tipo, dibujo)
        d = float(c.get("lejos", 0 if c.get("sobre") else LEJOS[es]))

        def estado(v: dict, todo: bool) -> dict:
            fuera: dict = {}
            if todo or "ancla" in v:
                fuera["ax"], fuera["ay"] = self._en_dibujo(dibujo, v.get("ancla", sitio["ancla"]), "`ancla`")
            if "en" in v or (todo and not c.get("sobre")):
                fuera["x"], fuera["y"] = self.px(v.get("en", sitio["en"]))
            elif todo:
                fuera["x"], fuera["y"] = 0, 0
            if "alto" in v:
                fuera["e"] = v["alto"] * self.H / bh
            elif "ancho" in v:
                fuera["e"] = v["ancho"] * self.W / bw
            elif todo:
                fuera["e"] = max(sitio["ancho"] * self.W / bw, sitio["alto"] * self.H / bh) if es == "fondo" else \
                    sitio["alto"] * self.H / bh if "alto" in sitio else sitio["ancho"] * self.W / bw
            for k, de, si_no in (("g", "gira", 0), ("dobla", "dobla", 0), ("alfa", "alfa", 1), ("d", "lejos", d)):
                if todo or de in v:
                    n = v.get(de, si_no)
                    if not es_num(n):
                        raise Falla(f"la capa «{quien}»: `{de}` es un número")
                    fuera[k] = math.radians(n) if k == "g" else n
            return {k: round(n, 4) for k, n in fuera.items()}

        base_e = {**estado(c, True), "sy": 1, "k": 1}
        va = []
        for t in lista(c.get("va")):
            self._claves(t, {"cuando", "tarda", "como", "en", "ancla", "alto", "ancho", "gira", "dobla", "alfa", "lejos", "tamano"}, f"`va` de «{quien}»")
            a = self.cuando(t.get("cuando"), self.f0)
            lleva = estado(t, False)
            if "tamano" in t:
                lleva["k"] = t["tamano"]
            como = self._uno(t.get("como", "suave"), CURVAS, "`como`")
            va.append({"f0": a, "f1": a + max(1, round(float(t.get("tarda", .5)) * FPS)), "como": como, "a": lleva})
            if set(lleva) - {"ax", "ay"}:
                self.pasa += range(a, va[-1]["f1"] + 1, 10)
        fuera = {"id": quien, "tex": textura(dibujo), "es": es, "base": base_e, "va": va, "vive": self._vive(c, es, dibujo),
                 "reacciona": [self._reacciona(r) for r in lista(c.get("reacciona"))], "articula": self._articula(c, dibujo, es)}
        if c.get("desde") is not None or c.get("hasta") is not None:
            fuera["ve"] = list(self._tramo({k: c.get(k) for k in ("desde", "hasta")}, self.f0 - 60, self.f1 + 60))
            self.pasa.append(fuera["ve"][0])
        if c.get("voltea"):
            fuera["voltea"] = True
        if s := c.get("sobre"):
            s = {"capa": s.partition(".")[0], "punto": s.partition(".")[2] or "centro"} if isinstance(s, str) else s
            p = self.punto({"capa": s.get("capa"), "punto": s.get("punto", "centro")}, "`sobre`")
            fuera["sobre"] = {**p, "sigue": s.get("sigue", .35 if "cuelga" in [v["tipo"] for v in fuera["vive"]] else 1)}
            fuera["base"]["k"] = s.get("tamano", 1)
            fuera["base"]["d"] = float(c.get("lejos", 0))
            if quien == s.get("capa"):
                raise Falla(f"«{quien}» no puede ir sobre sí misma")
        if "corre" in c:
            v = c["corre"]
            if not es_punto(v):
                raise Falla(f"«{quien}»: `corre` es [x, y], cuánto avanza por segundo, de 0 a 1 del cuadro")
            fuera["corre"] = [round(v[0] * self.W / FPS, 3), round(v[1] * self.H / FPS, 3), 0]
        if r := c.get("rodea"):
            fuera["rodea"] = self._rodea(r)
        self.puestas[quien] |= {"capa": fuera}
        return fuera

    def _sitio(self, es: str, tipo: str, dibujo: str) -> dict:
        """Dónde va y cuánto mide algo del que no se dice: según qué es y el tipo de plano."""
        h = self.formato == "horizontal"
        if es == "fondo":
            return {"ancla": "centro", "en": [.5, .5], "ancho": 1.22, "alto": 1.22}
        if es in ("frente", "gente"):
            return {"ancla": "abajo", "en": [.5, 1.04], "ancho": 1.3}
        if es == "objeto":
            return {"ancla": "centro", "en": [.5, .45], "alto": .36}
        if es == "nave":
            return {"ancla": "centro", "en": [.5, .45], "ancho": .95}
        if tipo in ("detalle", "primer"):
            cara = self.dib.tiene(dibujo, "cara")
            # En horizontal, uno dibujado de cerca o apaisado ya llena el cuadro; uno de pie hay que agrandarlo hasta su cara.
            an, al = self.dib.tamano(dibujo)
            lleno = self.dib.dibujos[dibujo.partition("#")[0]].get("cerca") or an > al
            return {"ancla": "cara" if cara else [.5, .25], "en": [.5, .42 if not h else .4], "alto": (1.25 if h and lleno else 2.2 if h else 1.35) * (1.4 if tipo == "detalle" else 1)}
        return {"medio": {"ancla": "abajo", "en": [.5, 1.05 if not h else 1.3], "alto": .86 if not h else 1.15},
                "entero": {"ancla": "abajo", "en": [.5, .84 if not h else .95], "alto": .62 if not h else .8},
                "general": {"ancla": "abajo", "en": [.5, .8 if not h else .88], "alto": .34 if not h else .5}}[tipo]

    def _vive(self, c: dict, es: str, dibujo: str) -> list[dict]:
        pide = c.get("vive")
        if pide is None:
            pide = {"personaje": "respira", "nave": "flota", "gente": "multitud", "frente": {"como": "mece", "fuerza": .25}}.get(es)
        fuera = []
        for v in lista(pide):
            v = {"como": v} if isinstance(v, str) else v
            self._claves(v, {"como", "fuerza", "ritmo", "fase", "desde", "hasta"}, "`vive`")
            tipo = self._uno(v.get("como"), VIVE, "`vive`")
            if tipo == "quieto":
                continue
            g = {"tipo": tipo, "k": v.get("fuerza", 1), "ritmo": v.get("ritmo", 1), "fase": v.get("fase", round(len(self.puestas) * 1.3, 2))}
            if "desde" in v or "hasta" in v:
                g["crece"] = list(self._tramo(v))
            fuera.append(g)
        return fuera

    def _reacciona(self, r: dict) -> dict:
        self._claves(r, {"cuando", "hasta", "como", "fuerza"}, "`reacciona`")
        como = self._uno(r.get("como"), REACCIONA, "`como` de `reacciona`")
        f = self.cuando(r.get("cuando"), self.f0)
        self.pasa.append(f)
        fuera = {"f": f, "como": como, "k": r.get("fuerza", 1), "dura": {"salto": 16, "asiente": 20}.get(como, 14)}
        if como == "tose":
            fuera["f1"] = self.cuando(r.get("hasta"), self.f1)
            self.pasa += range(f, fuera["f1"], 30)
        return fuera

    def _articula(self, c: dict, dibujo: str, es: str) -> list[dict]:
        """Las articulaciones: lo que está más allá de un punto gira con suavidad. Un personaje con su punto `cuello` mueve la cabeza solo."""
        pide = c.get("articula")
        if pide is None:
            pide = [{"punto": "cuello", "gira": 3.5, "ritmo": 2.1}] if es == "personaje" and self.dib.tiene(dibujo, "cuello") else []
        fuera = []
        alto = self.dib.tamano(dibujo)[1]
        for k, a in enumerate(lista(pide)):
            a = {"punto": a} if isinstance(a, str) else a
            self._claves(a, {"punto", "hacia", "gira", "ritmo", "fase", "fijo", "desde", "hasta", "ancho", "radio", "largo"}, "`articula`")
            hacia = a.get("hacia", [0, -1])
            if not es_punto(hacia) or not any(hacia):
                raise Falla("`hacia` de `articula` es [x, y]: hacia dónde cuelga o sube lo que se mueve ([0, -1] es hacia arriba)")
            j = {"p": self._en_dibujo(dibujo, a.get("punto"), "`articula`"), "dir": hacia, "a": round(math.radians(a.get("gira", 4)), 4),
                 "fijo": round(math.radians(a.get("fijo", 0)), 4), "ritmo": a.get("ritmo", 2.4), "fase": a.get("fase", k * 1.7),
                 "r": round(a.get("radio", .067) * alto, 1), "lat": round(a.get("ancho", .138) * alto, 1), "largo": round(a.get("largo", 0) * alto, 1)}
            if "desde" in a or "hasta" in a:
                j["ve"] = list(self._tramo(a))
                self.pasa += range(j["ve"][0], j["ve"][1], 30)
            fuera.append(j)
        if len(fuera) > 3:
            raise Falla(f"«{dibujo}»: hasta 3 articulaciones")
        return fuera

    def _rodea(self, r: dict) -> dict:
        """Una vuelta alrededor de algo, con profundidad: por detrás se aleja y por delante se acerca."""
        self._claves(r, {"centro", "ancho", "alto", "de", "a", "viene"}, "`rodea`")
        x, y = self.px(r.get("centro", [.5, .4]), "`centro`")
        fuera = {"x": x, "y": y, "rx": r.get("ancho", .32) * self.W, "ry": r.get("alto", .024) * self.H, "de": r.get("de", .2), "a": r.get("a", 1.38), "f0": self.f0, "f1": self.f1, "fin": self.f1}
        if "viene" in r:
            fuera["viene"] = fuera["f1"] = self.cuando(r["viene"], self.f1)
        self.pasa += range(self.f0, self.f1, 30)
        return fuera

    # ---------- lo que pasa alrededor ----------
    def _suelto(self, v, si_no: list) -> list:
        """Las formas pequeñas que saltan o salen: las del estilo («teja», «chispa») o un dibujo del proyecto."""
        fuera = []
        for q in lista(v) or si_no:
            if q in SUELTO:
                fuera.append([{"hoja": "hoja0", "papel": "papel0"}.get(q, q), SUELTO[q]])
            elif q in self.dib.dibujos or (q.partition("#")[0] in self.dib.dibujos and "#" in q):
                x0, _, x1, _ = self.dib.caja(q)
                self._usa(q, 190 / (x1 - x0) * 2)
                fuera.append([textura(q), 190])
            else:
                raise Falla(f"`que` «{q}»: va {', '.join(SUELTO)}, o un dibujo de dibujos.json")
        return fuera

    def _efecto(self, e: dict) -> dict:
        tipo = self._uno(e.get("tipo"), sorted(EFECTOS), "el efecto")
        self._claves(e, {"tipo", "en", "desde", "cuando", "hasta", "que", "cuantas", "fuerza", "hacia", "tamano", "lejos", "abre", "color"}, f"`{tipo}`")
        f0, f1 = self._tramo(e)
        k, d = float(e.get("fuerza", 1)), float(e.get("lejos", 4.8 if tipo == "bocanadas" else 3.4 if tipo == "polvareda" else 4.6))
        que = self._suelto(e.get("que"), {"salta": ["ladrillo", "piedra", "astilla"], "polvareda": ["polvo"], "chispazo": ["chispa"]}.get(tipo, ["vapor"]))
        if tipo in ("bocanadas", "polvareda") and any(q[0] not in NUBES for q in que):
            raise Falla(f"`{tipo}` lleva de `que`: {', '.join(NUBES)}")
        hacia = e.get("hacia", [0, -.24])
        if not es_punto(hacia):
            raise Falla("`hacia` es [x, y], cuánto se va, de 0 a 1 del cuadro")
        tam = e.get("tamano", [.065, .3] if tipo == "bocanadas" else 1)
        tam = [t * min(self.W, self.H) for t in tam] if isinstance(tam, list) else [tam, tam]
        if tipo == "salta":
            for (nombre, an), pedida in zip(que, lista(e.get("que")) or [""] * len(que)):
                lado = self._lado(nombre, an * tam[0])
                if lado > PIEZA * min(self.W, self.H) + 1:
                    raise Falla(f"`salta`: «{pedida or nombre}» mediría {lado / min(self.W, self.H):.0%} del cuadro y taparía la escena (hasta {PIEZA:.0%}): bájale `tamano`")
        self.pasa += range(f0, f1, 30) if tipo in ("bocanadas", "velocidad") else [f0]
        en = self.punto(e["en"]) if "en" in e else [self.W / 2, self.H * .5]
        self._suena({"salta": "escombro", "polvareda": "escombro", "chispazo": "chispa"}.get(tipo, "chorro" if que[0][0] == "vapor" and tipo == "bocanadas" else None), f0, .4 * min(1, k))
        return {"tipo": tipo, "f0": f0, "f1": f1, "en": en, "que": que, "n": int(e.get("cuantas", 24)), "k": k, "cada": 4, "dura": round(17 * k ** .5) + 4 * (que[0][0] == "humo"),
                "va": [hacia[0] * self.W, hacia[1] * self.H], "tam": tam, "d": d, "abre": float(e.get("abre", 1.1)), "color": self._uno(e.get("color", "crema"), LINEAS, "`color`"),
                "sem": 3 + 7 * len(self.pasa) % 40, "tope": round(PIEZA * min(self.W, self.H))}

    def _clima(self, c, capas: list) -> list[dict]:
        c = {"tipo": c} if isinstance(c, str) else c
        tipo = self._uno(c.get("tipo"), sorted(CLIMA), "`clima`")
        self._claves(c, {"tipo", "cuantas", "fuerza", "desde", "hasta", "en", "hacia", "lejos", "con", "ancho"}, f"`{tipo}`")
        f0, f1 = self._tramo({k: c.get(k) for k in ("desde", "hasta")}, self.f0 - 20, self.f1 + 20)
        k = float(c.get("fuerza", 1))
        basico = {"f0": f0, "f1": f1, "en": [0, 0], "que": [], "n": 0, "k": k, "cada": 4, "dura": 20, "va": [0, 0], "tam": [1, 1], "d": 9, "abre": 0, "color": "crema", "sem": 3 + self.k * 5}
        if "desde" in c:
            self.pasa += [f0, f0 + 30]
        if tipo in LLUEVE:
            que, n, va = LLUEVE[tipo]
            hacia = [c["hacia"][0] * self.W / FPS, c["hacia"][1] * self.H / FPS] if es_punto(c.get("hacia")) else [v * k ** .5 for v in va]
            self._suena({"lluvia": "lluvia", "monedas": "monedas"}.get(tipo), max(f0, self.f0), .3, self.f1)
            return [{**basico, "tipo": "llueve", "que": que, "n": int(c.get("cuantas", n * max(1, self.W / 1300))), "va": hacia}]
        if tipo == "aves":
            x, y = self.px(c.get("en", [.2, .2]))
            return [{**basico, "tipo": tipo, "en": [x, y], "n": int(c.get("cuantas", 4)), "va": [c.get("hacia", [.05, 0])[0] * self.W / FPS, 0], "d": c.get("lejos", 10.5)}]
        if tipo == "haces":
            return [{**basico, "tipo": tipo, "en": self.px(c.get("en", [.2, .48])), "n": int(c.get("cuantas", 3)), "va": [.13 * self.W, 0], "d": c.get("lejos", 10), "abre": c.get("hacia", [-.62, 0])[0]}]
        if tipo == "halo":
            return [{**basico, "tipo": tipo, "en": self.px(c.get("en", [.5, .5])), "d": c.get("lejos", 13)}]
        if tipo == "niebla":
            return [{**basico, "tipo": tipo, "en": self.px(c.get("en", [.5, .9])), "n": int(c.get("cuantas", 7)), "d": c.get("lejos", 7)}]
        # Nubes: un dibujo del proyecto, a tres distancias y cada una a su paso.
        con = c.get("con")
        if con not in self.dib.dibujos:
            raise Falla("`nubes` lleva `con`: el dibujo de una nube en dibujos.json")
        y = c.get("en", [.5, .16])[1]
        for n, (x, dy, ancho, d, v) in enumerate(((.18, 0, .3, 12.5, .04), (.86, .08, .42, 11, -.05), (.5, -.07, .24, 13, .025))[:int(c.get("cuantas", 3))]):
            capas.append(self._lamina({"id": f"nube-{n}", "dibujo": con, "es": "objeto", "en": [x, y + dy], "ancho": ancho * k, "lejos": d, "voltea": n % 2 == 1, "corre": [v, 0], "vive": "quieto"}, "general"))
        return []

    def _golpe(self, g: dict) -> dict:
        g = {"cuando": g} if isinstance(g, str) else g
        self._claves(g, {"cuando", "fuerza", "flash", "lineas", "en"}, "`golpes`")
        f, k = self.cuando(g.get("cuando"), self.f0), float(g.get("fuerza", .6))
        fuera = {"f": f, "k": k, "dura": round(10 + 7 * min(1.5, k)), "en": self.punto(g["en"]) if "en" in g else [self.W / 2, self.H / 2]}
        for c, van in (("flash", FLASHES), ("lineas", LINEAS)):
            if g.get(c):
                fuera[c] = self._uno(g[c], van, f"`{c}`")
        self.pasa.append(f)
        self._suena("golpe", f, min(1, .3 + .5 * k))
        return fuera

    def _animo(self, a) -> dict:
        a = {"tipo": a} if isinstance(a, str) else a
        self._claves(a, {"tipo", "desde", "hasta", "fuerza", "sube"}, "`animo`")
        tipo = self._uno(a.get("tipo"), ANIMOS, "`animo`")
        f0, f1 = self._tramo(a, self.f0 - 20, self.f1 + 20)
        self.pasa += [f0, f1]
        return {"tipo": tipo, "f0": f0, "f1": f1, "k": a.get("fuerza", .5 if tipo in ("calor", "recuerdo") else .85), "sube": round(a.get("sube", .4) * FPS) if "desde" in a else 0}

    def _camara(self, c, tipo: str) -> dict:
        antes = getattr(self, "camara_antes", None)
        c = {"idea": c} if isinstance(c, str) else dict(c or {})
        self._claves(c, {"idea", "va", "fuerza"}, "`camara`")
        if idea := c.get("idea"):
            self._uno(idea, CAMARAS, "`camara`")
            if idea == antes:
                self._mal(f"la cámara hace lo mismo que en el plano de antes («{idea}»): usa otra, o quítala y el estilo la elige")
        else:
            idea = next(i for i in [*CICLO_CAMARA[tipo][self.k % 3:], *CICLO_CAMARA[tipo]] if i != antes)
        self.camara_antes = idea
        k, zoom = float(c.get("fuerza", 1)), lambda a: REF * (1 - 1 / a)
        de, a = ({"x": x * k, "y": y * k, "z": zoom(1 + (z - 1) * k), "g": g * k, "yaw": w * k} for x, y, z, g, w in CAMARAS[idea])
        va = []
        for t in lista(c.get("va")):
            self._claves(t, {"cuando", "tarda", "como", "mira", "acerca", "gira"}, "`va` de la cámara")
            f = self.cuando(t.get("cuando"), self.f0)
            s: dict = {"f0": f, "f1": f + max(1, round(float(t.get("tarda", .5)) * FPS)), "como": self._uno(t.get("como", "suave"), CURVAS, "`como`"), "a": {}}
            if "mira" in t:
                s["mira"] = self.punto(t["mira"], "`mira`")
            if "acerca" in t:
                if not es_num(t["acerca"]) or not .7 <= t["acerca"] <= 5:
                    raise Falla("`acerca` de la cámara va de 0.7 a 5 (1 es como está)")
                s["a"]["z"] = round(zoom(t["acerca"]), 4)
            if "gira" in t:
                s["a"]["g"] = math.radians(t["gira"])
            self.pasa += range(f, s["f1"] + 1, 10)
            if s["f1"] - s["f0"] <= 14:
                self._suena("soplo", f - 3, .35)
            va.append(s)
        return {"de": {k: round(v, 4) for k, v in de.items()}, "a": {k: round(v, 4) for k, v in a.items()}, "va": va}

    def _vinetas(self, v: dict) -> dict:
        """La página partida: dos o tres viñetas de lo mismo desde otro sitio, que entran en cascada; una se abre y sigue el plano."""
        self._claves(v, {"cuando", "abre", "cuadros"}, "`vinetas`")
        cuadros = lista(v.get("cuadros"))
        if len(cuadros) not in (2, 3) or not all(isinstance(c, dict) for c in cuadros):
            raise Falla("`vinetas` lleva 2 o 3 `cuadros`")
        if sum(bool(c.get("abre")) for c in cuadros) != 1:
            raise Falla('una de las `vinetas` lleva `"abre": true`: la que se queda con toda la página')
        f = self.cuando(v.get("cuando"), self.f0 + 10)
        abre = self.cuando(v.get("abre"), f + 40)
        if abre - f < 18:
            raise Falla("las viñetas no dan tiempo a verse: de `cuando` a `abre` va más de medio segundo")
        W, H, n, m, aire = self.W, self.H, len(cuadros), 46, 40
        fuera, h = [], self.formato == "horizontal"
        largo = ((W if h else H) - 2 * m - aire * (n - 1)) / n
        s = (26 if h else 40)
        for i, c in enumerate(cuadros):
            self._claves(c, {"mira", "acerca", "sin", "abre"}, "una viñeta")
            a, b = m + i * (largo + aire), m + i * (largo + aire) + largo
            a0, a1, b0, b1 = a + (s if i else 0), a - (s if i else 0), b + (s if i < n - 1 else 0), b - (s if i < n - 1 else 0)
            q = [[a0, m], [b0, m], [b1, H - m], [a1, H - m]] if h else [[m, a0], [W - m, a1], [W - m, b1], [m, b0]]
            lado = [(0, -1.1), (0, 1.1), (0, -1.1)] if h else [(-1.06, 0), (1.06, 0), (0, .47)]
            fuera.append({"q": [[round(x), round(y)] for x, y in q], "entra": [lado[i][0] * W, lado[i][1] * H], "z": round(REF * (1 - 1 / float(c.get("acerca", 1.5))), 3),
                          "sin": lista(c.get("sin")), **({"mira": self.punto(c["mira"], "`mira`")} if "mira" in c else {}), **({"abre": True} if c.get("abre") else {})})
            self.pasa.append(f + 4 * i)
            self._suena("golpe", f + 4 * i, .35)
        self.pasa += [abre, abre + 10]
        self._suena("soplo", abre, .4)
        return {"f": f, "abre": abre, "cuadros": fuera}

    def _entra(self, e) -> dict:
        e = {"como": e} if isinstance(e, str) else dict(e or {})
        self._claves(e, {"como", "hacia", "con"}, "`entra`")
        como = e.get("como") or ("corte" if not self.k else next(p for p in [*CICLO_PASO[self.k % 4:], *CICLO_PASO] if p != getattr(self, "paso_antes", None)))
        self._uno(como, PASOS, "`entra`")
        if self.k and como != "corte" and como == getattr(self, "paso_antes", None) and e.get("como"):
            self._mal(f"se pasa de plano igual que antes («{como}»): usa otro, o quítalo y el estilo lo elige")
        self.paso_antes = como if self.k else None
        x, y = HACIA[self._uno(e.get("hacia", "izquierda"), HACIA, "`hacia`")]
        que, fuerza = e.get("con", "vapor"), {"barrido": .46}.get(como, 1)
        if como == "tapa":
            if que not in self.dib.dibujos:
                raise Falla('`tapa` lleva `con`: el dibujo que se viene al lente y deja ver el plano')
            self._usa(que, 2.2)
            que = textura(que)
        elif como == "nube":
            self._uno(que, NUBES, "`con` de `nube`")
        antes, luego = PASOS[como]
        if self.k:
            self._suena({"rompe": "rasga"}.get(como, None if como == "corte" else "soplo"), self.f0 - 6, .5)
        return {"tipo": como, "f": self.f0, "va": [x * fuerza, y * fuerza], "que": que, "antes": antes, "luego": luego}

    def _suena(self, que: str | None, f: int, volumen: float, hasta: int | None = None) -> None:
        if que:
            self.sonidos.append((max(0, f) / FPS, que, round(volumen, 2)))

    # ---------- las letras ----------
    def _letras(self, pide: list, golpes: list) -> None:
        for n, t in enumerate(pide):
            tipo = self._uno(t.get("tipo"), sorted(letras.TIPOS), "la letra")
            self._claves(t, {"tipo", "cuando", "hasta"} | letras.TIPOS[tipo], f"`{tipo}`")
            f0 = self.cuando(t.get("cuando"), self.f0) - (3 if t.get("cuando") is not None and tipo != "onomatopeya" else 0)
            f1 = self.cuando(t.get("hasta"), self.f1 - (0 if self.f1 == self.total else 2))
            if f1 - f0 < 12 and tipo != "onomatopeya":
                raise Falla(f"`{tipo}` dura {max(0, f1 - f0) / FPS:.1f} s: no da tiempo a leerlo")
            f0 = max(0, f0)
            hecha = letras.hacer(self, tipo, t, f0, max(f0 + 6, f1))
            self.clips.append({**hecha, "f0": f0, "f1": max(f0 + 6, f1), "plano": self.k})
            self.pasa += [f0, *hecha.get("pasa", [])]
            if hecha.get("dice"):
                self.pantalla.append({"k": self.k, "que": f"{self.que}, `{tipo}`", "textos": hecha["dice"], "hecho": t.get("hecho", self.m.get("hecho"))})
            # Una onomatopeya sin su golpe se ve pegada encima.
            if tipo == "onomatopeya" and not any(abs(g["f"] - f0) <= 4 for g in golpes):
                golpes.append(self._golpe({"cuando": (f0 - self.f0) / FPS, "fuerza": .5}))

    # ---------- lo que se vería mal ----------
    def _usa(self, dibujo: str, e: float) -> None:
        self.usados[dibujo] = max(self.usados.get(dibujo, 0), e)

    def estado(self, capa: dict, f: float) -> dict:
        """Dónde está una lámina en un cuadro, sin lo que se mueve al vivir; lo mismo que `sigue` de comic-planos.ts."""
        o = dict(capa["base"])
        for t in capa["va"]:
            if f < t["f0"]:
                continue
            k = curva(t["como"], (f - t["f0"] + (t["como"] == "corte")) / max(1, t["f1"] - t["f0"]))
            for c, a in t["a"].items():
                o[c] = math.exp(math.log(o[c]) + (math.log(a) - math.log(o[c])) * k) if c in ("e", "k") else o[c] + (a - o[c]) * k
        if s := capa.get("sobre"):
            de = self.puestas[s["capa"]]["capa"]
            p = self.estado(de, f)
            lado = -1 if de.get("voltea") else 1
            o["x"], o["y"] = p["x"] + (s["p"][0] - p["ax"]) * p["e"] * lado + o["x"], p["y"] + (s["p"][1] - p["ay"]) * p["e"] + o["y"]
            o["e"], o["d"] = p["e"] * o["k"], o["d"] or p["d"]
        if r := capa.get("rodea"):
            o["x"], o["y"] = r["x"], r["y"]
        if v := capa.get("corre"):
            o["x"], o["y"] = o["x"] + v[0] * (f - self.f0), o["y"] + v[1] * (f - self.f0)
        return o

    def vista(self, camara: dict, f: float) -> dict:
        k = curva("suave", (f - self.f0) / max(1, self.f1 - self.f0))
        o = {c: camara["de"][c] + (camara["a"][c] - camara["de"][c]) * k for c in camara["de"]}
        for t in camara["va"]:
            if f >= t["f0"]:
                q = curva(t["como"], (f - t["f0"] + (t["como"] == "corte")) / max(1, t["f1"] - t["f0"]))
                lleva = dict(t["a"])
                if "mira" in t:
                    x, y, d = self._donde(t["mira"], f)
                    lleva |= {"x": (x - self.W / 2) * d / REF, "y": (y - self.H / 2) * d / REF}
                for c, a in lleva.items():
                    o[c] += (a - o[c]) * q
        return o

    def _donde(self, p, f: float) -> tuple[float, float, float]:
        if isinstance(p, list):
            return p[0], p[1], REF
        c = self.puestas[p["capa"]]["capa"]
        o = self.estado(c, f)
        return o["x"] + (p["p"][0] - o["ax"]) * o["e"] * (-1 if c.get("voltea") else 1), o["y"] + (p["p"][1] - o["ay"]) * o["e"], o["d"]

    def en_pantalla(self, capa: dict, p: list[float], camara: dict, f: float) -> tuple[float, float, float]:
        """Dónde se ve un punto de un dibujo, con su cámara, y a cuántos px por px del dibujo."""
        x, y, d = self._donde({"capa": capa["id"], "p": p}, f)
        c, k = self.vista(camara, f), 0.0
        k = d / max(.3, d - c["z"])
        return (self.W / 2 + ((x - self.W / 2) - c["x"] * REF / d) * k, self.H / 2 + ((y - self.H / 2) - c["y"] * REF / d) * k, self.estado(capa, f)["e"] * k)

    def _cubre(self, capas: list, camara: dict) -> None:
        """El fondo llega a los cuatro bordes en todo el plano: si la cámara enseñaría su orilla, crece lo justo."""
        for c in capas:
            if c["es"] != "fondo" or c["id"] != "fondo":
                continue
            x0, y0, x1, y1 = self.dib.caja(self.puestas["fondo"]["dibujo"])
            falta = 1.0
            for i in range(25):
                f = self.f0 + (self.f1 - self.f0) * i / 24
                v, o = self.vista(camara, f), self.estado(c, f)
                lejos = self.H / 2 / TAN
                ancho, alto = (x1 - x0) * o["e"], (y1 - y0) * o["e"]
                k = o["d"] / max(.3, o["d"] - v["z"])
                X = (o["x"] + (.5 - (o["ax"] - x0) / (x1 - x0)) * ancho - self.W / 2 - v["x"] * REF / o["d"]) * k
                Y = (o["y"] + (.5 - (o["ay"] - y0) / (y1 - y0)) * alto - self.H / 2 - v["y"] * REF / o["d"]) * k
                g = abs(v["g"]) + abs(o["g"]) + .012
                mx = self.W / 2 * math.cos(g) + self.H / 2 * math.sin(g) + abs(X) + abs(math.tan(v["yaw"])) * lejos + 14
                my = self.H / 2 * math.cos(g) + self.W / 2 * math.sin(g) + abs(Y) + 14
                falta = max(falta, mx / (ancho * k / 2), my / (alto * k / 2))
            if falta > 1.45:
                self._mal(f"el fondo no llega a los bordes: agrándalo ({falta:.1f} veces su `ancho`), céntralo con `en` o mueve menos la cámara")
            for e in (c["base"], *(t["a"] for t in c["va"] if "e" in t["a"])):
                e["e"] = round(e["e"] * falta, 4)

    def _se_ve(self, tipo: str, capas: list, camara: dict) -> None:
        """El trazo nítido, el protagonista de buen tamaño y ninguna letra ni subtítulo sobre una cara."""
        cuadros = [self.f0 + round((self.f1 - self.f0) * i / 8) for i in range(9)]
        quienes = []
        for c in capas:
            dibujo = self.puestas[c["id"]]["dibujo"]
            # Lo que cuelga de otra lámina va donde vaya ella.
            suelta = not c.get("sobre")
            x0, y0, x1, y1 = self.dib.caja(dibujo)
            medio = [(x0 + x1) / 2, (y0 + y1) / 2]
            visto = []
            for f in cuadros:
                if "ve" in c and not c["ve"][0] <= f < c["ve"][1]:
                    continue
                x, y, e = self.en_pantalla(c, medio, camara, f)
                cuanto = min(1, self.estado(c, f)["alfa"])
                if cuanto and abs(x - self.W / 2) < self.W / 2 + (x1 - x0) * e / 2 and abs(y - self.H / 2) < self.H / 2 + (y1 - y0) * e / 2:
                    visto.append((e, (y1 - y0) * e / self.H))
            if not visto and not suelta:
                self._usa(dibujo, 1)
                continue
            if not visto:
                self._mal(f"«{c['id']}» no se ve: queda fuera del cuadro")
                continue
            peor = max(e for e, _ in visto)
            self._usa(dibujo, peor)
            cerca = tipo in ("primer", "detalle") and c["es"] == "personaje" and peor > NITIDO_CERCA and "blando" not in self.acepta
            if cerca:
                base = dibujo.partition("#")[0]
                quien = self.dib.dibujos[base].get("personajes") or []
                self._mal(f"«{c['id']}» se agranda {peor:.1f} veces en un plano {tipo} y la cara se vería blanda (hasta {NITIDO_CERCA:g}): pide su acercamiento como un dibujo "
                          f'suyo, en dibujos.json: "{base}-cara": {{"cerca": "{base}", "que": "…su gesto, en inglés…", "personajes": {json.dumps(quien)}, "puntos": {{"cara": [0.5, 0.42]}}}}')
            elif peor > NITIDO and "blando" not in self.acepta and c["es"] not in ("frente", "gente"):
                self._mal(f"«{c['id']}» se agranda {peor:.1f} veces y el trazo se vería blando (hasta {NITIDO:g}): pide ese acercamiento como un dibujo suyo, "
                          "con su cara o su mano llenando el cuadro, y úsalo en un plano aparte")
            if c["es"] == "personaje":
                quienes.append(max(a for _, a in visto))
            if self.dib.tiene(dibujo, "cara"):
                self._cara(c, dibujo, camara)
        if quienes and max(quienes) < CHICO[tipo] and "chico" not in self.acepta:
            self._mal(f"el personaje mide {max(quienes):.0%} del alto del cuadro y en un plano {tipo} lleva {CHICO[tipo]:.0%} o más: súbele `alto`, acerca la cámara o cambia `plano`")

    def _lado(self, tex: str, ancho: float) -> float:
        """El lado largo, en pantalla, de una pieza suelta de ese ancho; las del estilo son más o menos cuadradas."""
        nombre = tex.replace("--", "#")
        if nombre.partition("#")[0] not in self.dib.dibujos:
            return ancho
        x0, y0, x1, y1 = self.dib.caja(nombre)
        return ancho * max(1, (y1 - y0) / (x1 - x0))

    def _caras(self, capas: list) -> list[tuple[dict, list[float], float]]:
        """Las caras que hay en el plano: de quién, en qué punto de su dibujo y su radio, en px del dibujo."""
        fuera = []
        for c in capas:
            dibujo = self.puestas[c["id"]]["dibujo"]
            if c["es"] == "personaje" and self.dib.tiene(dibujo, "cara"):
                fuera.append((c, self.dib.punto(dibujo, "cara"), .05 * self.dib.tamano(dibujo)[1]))
        return fuera

    def _vuelan(self, efectos: list, capas: list, camara: dict) -> None:
        """Lo que salta no tapa una cara ni la escena: de varias maneras de saltar se toma la que mejor deja ver."""
        caras = self._caras(capas)
        for e in efectos:
            if e["tipo"] != "salta":
                continue
            f1 = min(e["f0"] + 45, self.f1)
            vistas = {f: self.vista(camara, f) for f in range(e["f0"] + 1, f1, 2)}
            donde = {f: [(*self.en_pantalla(c, p, camara, f)[:2], r * self.en_pantalla(c, p, camara, f)[2]) for c, p, r in caras if "ve" not in c or c["ve"][0] <= f < c["ve"][1]]
                     for f in vistas}
            de = e["en"] if isinstance(e["en"], list) else self._donde(e["en"], e["f0"])[:2]
            mejor, (cara, lleno) = min(((s, self._estorbo(e, s, de, vistas, donde)) for s in range(e["sem"], e["sem"] + 264, 11)), key=lambda q: (max(0, q[1][1] - 1), q[1][0], q[0]))
            if max(cara, lleno) > 1:
                self._mal(f"lo que salta ({', '.join(q[0] for q in e['que'])}) tapa la cara o casi todo el cuadro: pon menos `cuantas`, bájale `tamano` o sácalo de otro punto (`en`)")
            e["sem"] = mejor

    def _estorbo(self, e: dict, sem: int, de, vistas: dict, donde: dict) -> tuple[float, float]:
        """Cuánto estorba lo que salta con ese azar, en la cara y en el cuadro: más de 1 no se acepta. Las cuentas son las de `salta` en comic-planos.ts."""
        azar = lambda i, s: (v := math.sin(i * 127.1 + s * 311.7) * 43758.5453) - math.floor(v)
        cara, lleno = 0, 0.0
        for f, v in vistas.items():
            t, area, pega = (f - e["f0"]) / FPS, 0.0, False
            for i in range(e["n"]):
                a = -math.pi / 2 + (azar(i, 11 + sem) - .5) * e["abre"] * 2
                vel = 1600 * e["k"] * (.45 + azar(i, 12 + sem))
                d = max(.9, 5 - t * (azar(i, 13 + sem) * 5 - .6), v["z"] + .8)
                tex, an = e["que"][i % len(e["que"])]
                k = d / (d - v["z"])
                x = self.W / 2 + (de[0] + math.cos(a) * vel * t - self.W / 2 - v["x"] * REF / d) * k
                y = self.H / 2 + (de[1] + math.sin(a) * vel * t + 1500 * t * t - self.H / 2 - v["y"] * REF / d) * k
                r = min(self._lado(tex, an * e["tam"][0] * 5 / d * k), e["tope"]) / 2
                if -r < x < self.W + r and -r < y < self.H + r:
                    area += 2.4 * r * r
                    pega = pega or any(math.hypot(x - cx, y - cy) < r * .8 + cr * .4 for cx, cy, cr in donde[f] if r > cr * .5)
            cara += pega
            lleno = max(lleno, area / (self.W * self.H)) if t > .12 else lleno
        return cara / 2, lleno / .4

    def _tapan(self, capas: list, camara: dict) -> None:
        """Lo que pasa por delante del personaje no le tapa la cara ni llena el cuadro. Solo se sabe con el dibujo ya recortado."""
        caras = self._caras(capas)
        cuadros = [self.f0 + round((self.f1 - self.f0) * (i + .5) / 16) for i in range(16)]
        for c in capas if caras else []:
            dibujo = self.puestas[c["id"]]["dibujo"]
            x0, y0, x1, y1 = self.dib.caja(dibujo)
            medio, cara, cuadro = [(x0 + x1) / 2, (y0 + y1) / 2], 0, 0
            for f in cuadros:
                o = self.estado(c, f)
                if ("ve" in c and not c["ve"][0] <= f < c["ve"][1]) or o["alfa"] < .5:
                    continue
                x, y, e = self.en_pantalla(c, medio, camara, f)
                lado = -1 if c.get("voltea") else 1
                hay = lambda px, py: self.dib.llena(dibujo, medio[0] + (px - x) / e * lado, medio[1] + (py - y) / e)
                for suya, p, r in caras:
                    delante = o["d"] < self.estado(suya, f)["d"] - .05
                    if c is suya or c.get("sobre", {}).get("capa") == suya["id"] or not delante or ("ve" in suya and not suya["ve"][0] <= f < suya["ve"][1]):
                        continue
                    cx, cy, ce = self.en_pantalla(suya, p, camara, f)
                    if not (0 < cx < self.W and 0 < cy < self.H):
                        continue
                    cara += sum(hay(cx + a * r * ce * .6, cy + b * r * ce * .6) for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))) >= 3
                    cuadro += sum(hay((i + .5) / 10 * self.W, (j + .5) / 10 * self.H) for i in range(10) for j in range(10)) > 60
            if cara > 3:
                self._mal(f"«{c['id']}» pasa por delante y tapa la cara: bájala, apártala o hazla más pequeña")
            elif cuadro > 3:
                self._mal(f"«{c['id']}» pasa por delante y tapa casi todo el cuadro: hazla más pequeña o aléjala (`lejos`)")

    def _cara(self, c: dict, dibujo: str, camara: dict) -> None:
        cara = self.dib.punto(dibujo, "cara")
        for l in [x for x in self.clips if x["plano"] == self.k and x.get("caja")]:
            x0, y0, x1, y1 = l["caja"]
            for f in range(max(l["f0"] + 4, self.f0), min(l["f1"], self.f1), 6):
                if "ve" in c and not c["ve"][0] <= f < c["ve"][1]:
                    continue
                x, y, e = self.en_pantalla(c, cara, camara, f)
                r = .05 * self.dib.tamano(dibujo)[1] * e if self.puestas[c["id"]]["es"] == "personaje" else 10
                if x0 - r < x < x1 + r and y0 - r < y < y1 + r:
                    self._mal(f"`{l['tipo']}` tapa la cara de «{c['id']}» hacia el segundo {(f - self.f0) / FPS:.1f} del plano: muévela con `en`")
                    break
        a, b = (letras.SUB[self.formato] * self.H - 10, letras.SUB[self.formato] * self.H + 130)
        tapa = [f for f in range(self.f0 + 8, self.f1 - 4, 6) if a < self.en_pantalla(c, cara, camara, f)[1] < b and ("ve" not in c or c["ve"][0] <= f < c["ve"][1])]
        if len(tapa) > 3:
            self._mal(f"la cara de «{c['id']}» queda bajo los subtítulos (van del {a / self.H:.0%} al {b / self.H:.0%} del alto): súbela o bájala")

    def cara_en(self, k: int, f: int) -> tuple[float, float] | None:
        """Dónde se ve la cara del personaje en un cuadro del plano `k`."""
        for c in self.doc["planos"][k]["capas"]:
            dibujo = next((q["dibujo"] for q in self.vistos[k].values() if q.get("capa") is c), "")
            if c["es"] == "personaje" and dibujo and self.dib.tiene(dibujo, "cara"):
                self.f0, self.f1 = self.tramos[k]
                self.puestas = self.vistos[k]
                return self.en_pantalla(c, self.dib.punto(dibujo, "cara"), self.doc["planos"][k]["camara"], f)[:2]
        return None

    def _pasa_algo(self) -> None:
        if "lento" in self.acepta:
            return
        va = sorted({min(max(f, self.f0), self.f1) for f in self.pasa} | {self.f1})
        for a, b in zip(va, va[1:]):
            if (b - a) / FPS > SIN_NADA:
                self._mal(f"{(b - a) / FPS:.1f} s sin que pase nada nuevo (desde el segundo {(a - self.f0) / FPS:.1f}): ata algo a una palabra de ahí —un `golpe`, una letra, un "
                          "gesto (`reacciona`), la cámara (`va`) o un efecto—, o parte el plano")

    def _seguidos(self) -> None:
        tipos = [m.get("plano", "medio") for m in self.planos]
        fondos = [m.get("fondo") if isinstance(m.get("fondo"), str) else (m.get("fondo") or {}).get("dibujo") for m in self.planos]
        for k in range(1, len(tipos)):
            que = f"plano {k + 1} («{self.planos[k].get('palabra', '')}»)"
            if fondos[k] == fondos[k - 1] and tipos[k] == tipos[k - 1]:
                self.errores.append(f"{que}: es el mismo fondo y el mismo tipo de plano que el de antes: acércate, aléjate o cambia de sitio")
        for k in range(2, len(tipos)):
            if tipos[k] == tipos[k - 1] == tipos[k - 2]:
                self.errores.append(f"plano {k + 1} («{self.planos[k].get('palabra', '')}»): van tres planos «{tipos[k]}» seguidos: cambia el tamaño de uno")


__all__ = ["Direccion", "FORMATOS"]
