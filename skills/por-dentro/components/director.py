"""director.py — de los momentos ya cronometrados a `src/edicion.json`.

    componer(leido, cajas, escenas, subs, total)  →  Hecho(edicion, golpes, fallos)

El objeto es el escenario: `dentro` lleva el plan (los cuadros clave de cada variable y canal, los planos de la cámara y los
cortes), que lee `plantilla/src/plan.ts`. Los textos son capas del Editor; un rótulo lleva `data-ancla`, y la plantilla le
tiende el hilo hasta su pieza en cada cuadro. El sitio de los rótulos lo busca `scripts/rotular.mjs` con esas mismas cuentas.
`cajas` es `public/mallas.json`: la caja y los puntos salidos de cada pieza.
"""
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import NamedTuple

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(AQUI))
import datos as D  # noqa: E402
import declaracion as d  # noqa: E402
import letras  # noqa: E402
from comp import FPS, esc  # noqa: E402
from disco import guardar_json  # noqa: E402
from momentos import palabras_de, titulo_portada  # noqa: E402
from subtitulos import grupos_de_lineas, linea  # noqa: E402

FIJOS = {
    "es-419": {"fuente": "Fuente", "mas": "y {n} más", "cambio": "¿Y si…?"},
    "en": {"fuente": "Source", "mas": "and {n} more", "cambio": "What if…?"},
}
NODE = ("node", "--experimental-strip-types", "--no-warnings")
# Lo que tarda en llegar cada cosa, en segundos, si el paso no dice otra.
TARDA = 1.3
# El ángulo de cada tratamiento si el guion no pide otro: dos seguidos no miran igual.
MIRADA = {"entero": (28, 12), "abierto": (14, 11), "corte": (-10, 10), "mecanismo": (16, 8), "flujo": (-6, 10), "escala": (10, 16), "cambio": (22, 9), "detalle": (34, 14), "texto": (-30, 18), "capitulo": (38, 20)}
SONIDO = {"abierto": ("deslize_1", 0.1), "corte": ("corte_1", 0.12), "flujo": ("deslize_2", 0.08), "escala": ("moneda_1", 0.12), "cambio": ("cierre_1", 0.1), "detalle": ("swish_1", 0.07),
          "mecanismo": ("swish_1", 0.06), "entero": ("deslize_2", 0.07), "texto": ("impact_1", 0.07), "capitulo": ("impact_1", 0.08)}


class Hecho(NamedTuple):
    edicion: dict
    golpes: list
    fallos: list


def F(t: float) -> int:
    return round(t * FPS)


# Lo que se prueba cuando un nombre no cabe: cuánto se corre el plano, en partes del cuadro, y cuánto queda de su tamaño.
AIRES = ((0, 0.88), (-0.08, 0.92), (0.08, 0.92), (0, 0.76), (-0.1, 0.8), (0.1, 0.8), (-0.14, 0.72), (0.14, 0.72))


def con_aire(h: dict, corre: float, escala: float) -> dict:
    w, alto = h["w"] * escala, h["h"] * escala
    return {"x": round(min(max(h["x"] + (h["w"] - w) / 2 + corre, 0.02), 0.98 - w), 4), "y": round(h["y"] + (h["h"] - alto) / 2, 4), "w": round(w, 4), "h": round(alto, 4)}


def rotular(objeto: dict, cajas: dict, plan: dict, tandas: list[dict], miradas: list[dict], casa_mallas: Path | None = None) -> dict:
    """El sitio de cada rótulo y lo que no se ve. Con las mallas de un órgano son segundos por tanda: van repartidas."""
    solo = {k: {**{c: v[c] for c in ("min", "max", "cerco") if c in v},
                "cortes": {c: {"atras": {"cerco": x["atras"].get("cerco")}} if x.get("atras") else {} for c, x in (v.get("cortes") or {}).items()}} for k, v in cajas.items()}
    n = min(max(1, (os.cpu_count() or 2) - 1), 4, max(1, len(tandas) + len(miradas)))
    with tempfile.TemporaryDirectory(prefix="hermit-dentro-") as casa:
        van = []
        for k in range(n):
            pide, da = Path(casa) / f"pide-{k}.json", Path(casa) / f"da-{k}.json"
            guardar_json(pide, {"objeto": objeto, "cajas": solo, "plan": plan, "tandas": tandas[k::n], "miradas": miradas[k::n]}, indent=None)
            van.append((da, subprocess.Popen([*NODE, str(SKILL / "scripts" / "rotular.mjs"), str(pide), str(da), *([str(casa_mallas)] if casa_mallas else [])],
                                             stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, encoding="utf-8")))
        junto: dict = {"puestos": [], "mal": [], "tapadas": []}
        for da, p in van:
            _, dice = p.communicate()
            if p.returncode:
                for _, q in van:
                    q.kill()
                sys.exit(f"✗ rotular.mjs: {dice[-1500:]}")
            for c, xs in json.loads(da.read_text(encoding="utf-8")).items():
                junto[c] += xs
        return junto


NIEGAN = {"no", "ni", "nunca", "nada", "nadie", "sin", "tampoco", "not", "never", "nothing", "nobody", "without"}


def frases(subs: list) -> list[list]:
    """Las palabras con su tiempo, partidas en las frases del guion."""
    fuera: list[list] = [[]]
    for s in subs:
        if fuera[-1] and re.search(r"[.!?…][\"'”’»)]*$", fuera[-1][-1][2]):
            fuera.append([])
        fuera[-1].append(s)
    return [f for f in fuera if f]


def repite(frase: list[str], f0: int, f1: int, dichos: list[tuple]) -> bool:
    """Si la frase entera es lo que ya dice un título que está puesto de principio a fin: sus palabras, en su orden, y poco más
    («¿Cómo sabe un candado que es tu llave?» con «¿Cómo sabe que es tu llave?»). Ante la duda, no."""
    suyas = palabras_de(" ".join(frase))
    for a, b, texto in dichos:
        titulo = palabras_de(texto)
        faltan, resto = list(titulo), []
        for q in suyas:
            if faltan and q == faltan[0]:
                faltan.pop(0)
            else:
                resto.append(q)
        if a <= f0 and f1 <= b and titulo and not faltan and len(titulo) >= 0.7 * len(suyas) and not NIEGAN & set(resto):
            return True
    return False


class _Director:
    def __init__(self, leido: dict, cajas: dict, escenas: list[dict], total: float, casa: Path | None):
        self.casa = casa
        self.l, self.o, self.cajas = leido, leido["objeto"], cajas
        self.m = letras.Mesa(leido["formato"] == "vertical")
        self.v = self.m.v
        self.letra = letras.ASPECTOS[leido["aspecto"]]
        self.fijos = FIJOS[leido["idioma"]]
        self.fin = F(max([total] + [e["t1"] for e in escenas]))
        cortes = [F(e["t0"]) for e in escenas] + [self.fin]
        self.pasos = [{**p, "f0": a, "f1": max(a + 1, b), "g": leido["momentos"][p["momento"]]["g"][p["paso"]]} for p, a, b in zip(leido["planos"], cortes, cortes[1:])]
        self.clips: list[dict] = []
        self.golpes: list = [(0.0, "impact_1", 0.07)]
        self.fallos: list[str] = []
        self.vars = {k: [[0, v]] for k, v in self.o["variables"].items()}
        self.canales: dict[str, list] = {}
        self.cortes, self.variantes, self.planos, self.tandas = [], [], [], []
        self.miradas: list[dict] = []
        # Lo que dicen los títulos mientras están: el subtítulo no lo repite.
        self.dichos: list[tuple] = []

    # ---- Las capas de texto.

    def capa(self, f0: int, f1: int, html: str, pieza: str, z: int = 20, cls: str = "pd-capa", **kw) -> None:
        self.clips.append(d.capa(f"c{len(self.clips) + 1}", f0, f1, html, pieza=pieza, z=z, cls=cls, editable=d.tipo_de(pieza) in d.EDITABLES, **kw))

    def bloque(self, texto: str, cls: str, hueco: tuple, letra: str, *, y: float | None = None, piso: float | None = None, entra: str = "", minima: float = letras.MINIMA,
               alto: float = 1.12) -> tuple[str, float]:
        x, ancho, tam, renglones = hueco
        t, rs, _ = letras.cabe(texto, ancho, tam, self.letra[letra], renglones, minima)
        h = len(rs) * t * alto
        y = piso - h if piso is not None else y
        llega = f' data-entra="{entra}"' if entra else ""
        html = (f'<div class="{cls}" style="left:{x}px;top:{y:.0f}px;width:{ancho}px;font-size:{t}px"{llega}'
                f'{d.caja(ancho, tam, letras.EM[self.letra[letra]], renglones)}>{esc(texto)}</div>')
        return html, h

    # ---- El plan.

    def clave(self, cual: str, f: int, v: float, tarda: int, nada: float = 0.0) -> None:
        ks = self.canales.setdefault(cual, [[0, nada]])
        if ks[-1][1] == v:
            return
        if tarda <= 0 or f <= 0:
            if f <= 0:
                ks[:] = [[0, v]]
            else:
                ks += [[f, ks[-1][1]], [f, v]]
            return
        ks += [[f, ks[-1][1]], [f + tarda, v]]

    def mueve(self, k: str, x: dict, f0: int, f1: int, tarda: int) -> None:
        ks = self.vars[k]
        va = ks[-1][1]
        if "por_s" in x:
            ks += [[f0, va], [f1, va + x["por_s"] * (f1 - f0) / FPS, 1]]
        elif "de" in x:
            ks += [[f0, va], [f0, x["de"]], [f1, x["a"], 1]]
        else:
            ks += [[f0, va], [f0 + tarda, x["a"]]]

    def planear(self) -> None:
        ya: dict = {"abre": 0, "corte": None, "fantasma": [], "caminos": [], "fuera": [], "brilla": [], "variante": None, "escala": None, "mira": [], "az": 28.0, "el": 12.0, "fov": 24.0}
        corre: dict[str, dict] = {}
        texto = {}
        lado = 1
        for n, p in enumerate(self.pasos):
            mo, g, f0, f1 = self.l["momentos"][p["momento"]], p["g"], p["f0"], p["f1"]
            nuevo = p["paso"] == 0
            tarda = max(1, min(F(g.get("tarda", TARDA)), round((f1 - f0) * 0.8)))
            # De un corte a otro se pasa con la toma ya abierta: cerrarlo delante de la cámara llena el cuadro de pared.
            otro = bool(ya["corte"] and g.get("corte") and g["corte"] != ya["corte"])
            corta = g.get("entra") == "corta" or n == 0 or otro
            sin = {**ya}
            if nuevo:
                az, el = MIRADA[mo["tipo"]]
                ya |= {"mira": [], "az": float(az), "el": float(el), "fov": 24.0}
                texto = self.escribir(p["momento"], n, 0 if corta else round(tarda * 0.6))
            ya |= {k: v for k, v in g.items() if k in ya}
            t = 0 if corta else tarda
            # Lo que se ve, se abre y se corta.
            self.clave("abre", f0, ya["abre"], t)
            if ya["corte"] != sin["corte"]:
                if sin["corte"] and self.cortes:
                    self.cortes[-1]["f1"] = f0 + (0 if ya["corte"] else t)
                if ya["corte"]:
                    self.cortes.append({"f0": f0, "f1": self.fin + 99, **ya["corte"]})
                # El corte se ve entrar aunque el plano sea nuevo: es lo que se cuenta.
                self.clave("corte", f0, 1 if ya["corte"] else 0, tarda if ya["corte"] and n and not otro else t)
                if ya["corte"]:
                    self.golpes.append((f0 / FPS, "corte_1", 0.12))
            for canal, antes, ahora in (("fantasma", sin["fantasma"], ya["fantasma"]), ("camino", sin["caminos"], ya["caminos"]), ("brilla", sin["brilla"], ya["brilla"])):
                for i in dict.fromkeys([*antes, *ahora]):
                    # Tras un corte seco todo está ya puesto; solo lo que se enciende se ve encender.
                    self.clave(f"{canal}:{i}", f0, 1 if i in ahora else 0, 0 if corta and not (canal == "brilla" and i in ahora) else min(tarda, 20))
            for i in dict.fromkeys([*sin["fuera"], *ya["fuera"]]):
                self.clave(f"ve:{i}", f0, 0 if i in ya["fuera"] else 1, 0 if corta else min(tarda, 20), 1.0)
            for i in self.o["piezas"]:
                if i.split("-")[0] == "escala":
                    self.clave(f"ve:{i}", f0, 1 if ya["escala"] else 0, 0 if corta else 12)
            if ya["variante"] != sin["variante"]:
                if sin["variante"]:
                    self.variantes[-1]["f1"] = f0
                if ya["variante"]:
                    self.variantes.append({"f0": f0, "f1": self.fin + 99, "id": ya["variante"]})
            for k, x in (g.get("vars") or {}).items():
                corre.pop(k, None)
                if "por_s" in x:
                    corre[k] = x
                else:
                    self.mueve(k, x, f0, f1, tarda)
            for k, x in corre.items():
                self.mueve(k, x, f0, f1, tarda)
            # Lo que se nombra se enciende un momento cuando se nombra.
            for r in g.get("nombres") or []:
                if "punto" not in r and r["pieza"] not in ya["brilla"] and f1 - f0 > 24:
                    self.clave(f"brilla:{r['pieza']}", f0, 0.55, 8)
                    self.clave(f"brilla:{r['pieza']}", f0 + 14, 0, 12)
            # El plano: uno nuevo si cambia lo que se mira.
            if nuevo or any(k in g for k in ("mira", "az", "el", "fov", "abre", "corte")):
                if not nuevo and "az" not in g and "corte" not in g:
                    ya["az"] += 9 * lado
                lado = -lado
                luego = next((q for q in range(n + 1, len(self.pasos)) if self.pasos[q]["paso"] == 0 or any(k in self.pasos[q]["g"] for k in ("mira", "az", "el", "fov", "abre", "corte"))), None)
                hasta = self.fin if luego is None else self.pasos[luego]["f0"]
                if texto["hasta"] <= f0:
                    texto = self.vacio(f0)
                nombres = any(self.pasos[q]["g"].get("nombres") for q in range(n, luego or len(self.pasos)))
                mira = ya["mira"] + (["escala"] if ya["escala"] and ya["mira"] else [])
                entero = self.entero(ya["mira"])
                self.planos.append({"f0": f0, "f1": hasta, "corta": corta, "llega": 0 if corta else tarda, "ids": mira, "az": ya["az"], "el": ya["el"], "fov": ya["fov"],
                                    "hueco": self.m.hueco(texto["arriba"], texto["abajo"], texto["columna"], nombres, lado, entero, ya["abre"] > 0 or bool(ya["escala"]), self.hondo(ya) if ya["corte"] or ya["fantasma"] else 0.0), "gira": g.get("gira", 2.2 * lado), "acerca": g.get("acerca", 0.012)})
                self.rotulos = None
                miran = [i for i in dict.fromkeys([*ya["mira"], *ya["brilla"]]) if i in ya["mira"] or not ya["mira"]]
                if miran:
                    self.miradas.append({"id": str(n), "f": hasta - 1, "ids": miran})
                if not nuevo:
                    self.golpes.append((f0 / FPS, "swish_1", 0.05))
            if g.get("nombres") or nuevo:
                self.nombrar(n, g.get("nombres") or [], texto, 0 if corta else tarda)
            if nuevo and n:
                self.golpes.append((f0 / FPS, *SONIDO[mo["tipo"]]))
                if mo["tipo"] == "abierto":
                    self.golpes.append(((f0 + tarda) / FPS, "click_1", 0.08))
        for c in self.cortes:
            c["f1"] = min(c["f1"], self.fin + 99)

    def entero(self, mira: list[str]) -> bool:
        """Si el plano es del objeto entero, o casi: el que llena el cuadro hasta abajo."""
        ids = [i for i in self.cajas if i.split("-")[0] != "escala"]
        alto = lambda van: max(self.cajas[i]["max"][1] for i in van) - min(self.cajas[i]["min"][1] for i in van)
        suyas = [i for i in mira if i in self.cajas]
        return not suyas or alto(suyas) >= 0.7 * alto(ids)

    def hondo(self, ya: dict) -> float:
        """Hasta qué parte del alto del objeto, desde arriba, llega lo que lleva dentro (los vasos van por fuera)."""
        ids = [i for i in self.o["piezas"] if i in self.cajas and i.split("-")[0] != "escala" and i not in ya["fuera"]]
        cascaras = [i for i in ids if self.o["piezas"][i].get("cascara")]
        if not cascaras:
            return 0.0
        arriba, abajo = max(self.cajas[i]["max"][1] for i in ids), min(self.cajas[i]["min"][1] for i in cascaras)
        dentro = [self.cajas[i]["min"][1] for i in ids if i not in cascaras and self.o["piezas"][i]["solido"]["forma"] != "vasos" and self.cajas[i]["min"][1] > abajo]
        return (arriba - min(dentro)) / (arriba - abajo) if dentro else 0.0

    def ultimo(self, n: int) -> int:
        """El último paso del momento de este paso."""
        k = self.pasos[n]["momento"]
        return max(i for i, p in enumerate(self.pasos) if p["momento"] == k)

    def vacio(self, hasta: int) -> dict:
        return {"ocupado": [], "arriba": 200.0, "abajo": 1320.0, "columna": False, "hasta": hasta + 10**9}

    def escribir(self, k: int, n: int, vuela: int = 0) -> dict:
        """El título, la nota y la fuente de un momento. Devuelve lo que ocupan, para la cámara y los rótulos. El título se va
        con el primer cambio de plano después de haberse podido leer: en los planos cerrados taparía lo que se explica. Y entra cuando la
        cámara ya casi está (`vuela`): antes, lo que viene del plano anterior le pasaría por debajo."""
        mo = self.l["momentos"][k]
        ocupado, arriba, abajo, columna = [], 200.0, 1320.0, False
        a, fin = self.pasos[n]["f0"], self.pasos[self.ultimo(n)]["f1"]
        dice = str(mo.get("titulo") or mo.get("texto") or mo.get("capitulo") or "")
        lee = F(3.6 if mo.get("nota") else min(2.2, 0.8 + 0.25 * len(dice.split()))) + vuela // 3
        b = next((p["f0"] for p in self.pasos[n + 1:self.ultimo(n) + 1] if p["f0"] - a >= lee and any(q in p["g"] for q in ("mira", "az", "el", "fov", "abre", "corte"))), fin)
        self.dichos.append((a, b, dice))
        x, ancho = self.m.titulo[:2]
        if any(mo.get(q) for q in ("titulo", "texto", "capitulo")) or mo["tipo"] == "cambio":
            self.capa(a, b, '<i class="pd-velo pd-arriba" data-entra="aparece 0 10"></i>', "adorno", 5)
        aparece = "" if a == 0 else f"sube {vuela} 12"
        if mo["tipo"] in ("texto", "capitulo"):
            html, h = self.bloque(mo[mo["tipo"]], f"pd-idea{' pd-cap' if mo['tipo'] == 'capitulo' else ''}", self.m.texto, "titulo", y=self.m.y_texto, entra=f"sube {vuela} 14", minima=0.6, alto=1.08)
            self.capa(a, b, html, "texto", 30)
            ocupado.append([self.m.texto[0], self.m.y_texto - 10, self.m.texto[1], h + 40])
            arriba, columna = self.m.y_texto + h + 40, not self.v
        y = float(self.m.y_titulo)
        if mo["tipo"] == "cambio":
            self.capa(a, b, self.bloque(self.fijos["cambio"], "pd-si", (x, ancho, 48, 1), "titulo", y=y, entra=f"sube {vuela} 10")[0], "texto", 31)
            y += 74
            arriba, columna = y, not self.v
        if mo.get("titulo"):
            html, h = self.bloque(mo["titulo"], "pd-titulo", self.m.titulo, "titulo", y=y, entra=aparece)
            self.capa(a, b, html, "texto", 30)
            ocupado.append([x, y - 10, ancho, h + 20])
            y += h + 26
            arriba, columna = y, not self.v
        if mo.get("nota"):
            if self.v:
                html, h = self.bloque(mo["nota"], "pd-nota", self.m.nota, "texto", piso=self.m.piso_nota, entra=aparece and f"sube {vuela + 6} 12", minima=0.9, alto=1.18)
                abajo = self.m.piso_nota - h - 26
                ocupado.append([x, abajo + 16, ancho, h + 20])
            else:
                html, h = self.bloque(mo["nota"], "pd-nota", self.m.nota, "texto", y=y, entra=aparece and f"sube {vuela + 6} 12", minima=0.9, alto=1.18)
                ocupado.append([x, y - 10, ancho, h + 20])
                columna = True
            self.capa(a, b, html, "texto", 30)
        fuentes = list(dict.fromkeys(self.l["hechos"]["fuentes"][q]["nombre"] for h in mo["hechos"] for q in self.l["hechos"]["hechos"][h]["fuente"]))
        if mo["tipo"] == "escala":
            fuentes.append(D.COSAS[mo["escala"]]["fuente"])
        for n in range(len(fuentes), 0, -1):
            dicho = f"{self.fijos['fuente']}: {', '.join(fuentes[:n])}" + (f" {self.fijos['mas'].format(n=len(fuentes) - n)}" if n < len(fuentes) else "")
            if letras.cabe(dicho, *self.m.fuente[1:3], self.letra["texto"], self.m.fuente[3], 1.0)[2] or n == 1:
                self.capa(a, fin, self.bloque(dicho, "pd-fuente", self.m.fuente, "texto", y=self.m.y_fuente, entra=aparece and "aparece 0 8", minima=0.8)[0], "texto", 30)
                break
        return {"ocupado": ocupado, "arriba": arriba, "abajo": abajo, "columna": columna, "hasta": b}

    def nombrar(self, n: int, nombres: list[dict], texto: dict, tarda: int) -> None:
        """Los rótulos de un paso se quedan hasta que cambia el plano: los que se ven a la vez se colocan juntos."""
        if not nombres:
            return
        f0 = self.pasos[n]["f0"]
        hasta = self.planos[-1]["f1"]
        if self.rotulos is None:
            self.rotulos = {"rotulos": [], "libre": list(self.m.libre), "ocupado": texto["ocupado"]}
            self.tandas.append(self.rotulos)
        # Detrás de los subtítulos y de la fuente no se señala nada.
        if self.m.franja not in self.rotulos["ocupado"]:
            self.rotulos["ocupado"] = [*self.rotulos["ocupado"], self.m.franja]
        # Llega cuando la cámara ya casi está: en pleno vuelo no se lee.
        cambia = self.planos[-1]["f0"] == f0
        entra = f0 + (round(tarda * 0.72) if cambia else 0)
        ancho, tam, renglones = self.m.rotulo
        for i, r in enumerate(nombres):
            t, rs, _ = letras.cabe(r["texto"], ancho, tam, self.letra["texto"], renglones, 0.9)
            w = max(letras.mide(x, t, self.letra["texto"]) for x in rs) + 6
            a = min(entra + 5 * i, hasta - 12)
            # El mismo nombre en más renglones, por si a lo ancho no cabe.
            largo = max(letras.mide(q, t, self.letra["texto"]) for q in r["texto"].split())
            es = letras.parte(r["texto"], max(largo, w * 0.62), t, self.letra["texto"])
            otra = {"otra": [round(max(letras.mide(q, t, self.letra["texto"]) for q in es)) + 35, round(len(es) * t * 1.1) + 12]} if len(rs) < len(es) <= renglones else {}
            self.rotulos["rotulos"].append({"id": f"{len(self.tandas)}-{len(self.rotulos['rotulos'])}", "f0": a, "f1": hasta, "w": round(w) + 29, "h": round(len(rs) * t * 1.1) + 12, **otra,
                                            "pieza": r["pieza"], **({"punto": r["punto"]} if "punto" in r else {}), "_": (r.get("cota"), r["texto"], t, len(rs), self.pasos[n])})
            self.golpes.append((a / FPS, "tick_1", 0.05))

    def rotulos_a_capas(self, plan: dict) -> None:
        dichos = {}
        for t in self.tandas:
            for r in t["rotulos"]:
                dichos[r["id"]] = (r, *r.pop("_"))
        if not self.tandas and not self.miradas:
            return
        r = rotular(self.o, self.cajas, plan, self.tandas, self.miradas, self.casa)
        # Un nombre que no cabe pide aire: se prueba su plano algo más lejos o corrido, y se queda el primero donde caben todos.
        for corre, escala in AIRES:
            faltan = {int(x.split("-")[0]) - 1 for x in r["mal"] if x.endswith("|sin sitio")}
            if not faltan:
                break
            tandas = [self.tandas[n] for n in sorted(faltan)]
            for t in tandas:
                a, b = min(q["f0"] for q in t["rotulos"]), max(q["f1"] for q in t["rotulos"])
                for p in self.planos:
                    if p["f0"] < b and p["f1"] > a:
                        p["hueco"] = con_aire(self.huecos.setdefault(p["f0"], p["hueco"]), corre, escala)
            otra = rotular(self.o, self.cajas, plan, tandas, [], self.casa)
            suyo = lambda x: int(x.split("-")[0]) - 1 in faltan
            r = {**r, "mal": [x for x in r["mal"] if not suyo(x)] + otra["mal"], "puestos": [x for x in r["puestos"] if not suyo(x["id"])] + otra["puestos"]}
        for x in r["tapadas"]:
            n, id_ = x.split("|")
            self.fallos.append(f"{self.donde(self.pasos[int(n)])}: se mira «{self.o['piezas'][id_]['nombre']}» y no se ve: algo la tapa o la encierra. Ábrelo (`abre`), córtalo (`corte`), pon lo de delante en `fantasma` o cambia el `az`")
        for x in r["mal"]:
            id_, porque = x.split("|")
            _, _, texto, _, _, p = dichos[id_]
            dice = {"no se ve": "su pieza no se ve ahí: algo la tapa o está en `fuera`", "se sale del cuadro": "su pieza queda fuera del cuadro: inclúyela en `mira`",
                    "sin sitio": "no cabe sin tapar nada: quita un rótulo, acórtalo, o nombra un punto de `puntos` si la pieza llena el cuadro"}[porque]
            self.fallos.append(f"{self.donde(p)}: el rótulo «{texto}»: {dice}")
        for x in r["puestos"]:
            q, cota, texto, tam, rs, _ = dichos[x["id"]]
            w, h = q["otra"] if x.get("otra") else (q["w"], q["h"])
            rs = round((h - 12) / (tam * 1.1))
            suya, em = q["pieza"], letras.EM[self.letra["texto"]]
            ancla = " ".join(f"{v:.4g}" for v in x["ancla"])
            # Lo que se mide lleva su cota, de un lado al otro.
            mide = f'<u class="pd-cota" data-cota="{" ".join(f"{v:.4g}" for p in cota for v in p)}"></u>' if cota else ""
            self.capa(q["f0"], q["f1"], f'<i class="pd-hilo"></i><b class="pd-punta"></b>{mide}<div class="pd-rotulo" data-ancla="{suya} {ancla}" data-entra="aparece 0 8" '
                      f'style="left:{x["x"]}px;top:{x["y"]}px;width:{w}px;height:{h}px;font-size:{tam}px"{d.caja(w - 28, tam, em, rs)}>{esc(texto)}</div>', "nombre", 25)

    def suenan(self) -> None:
        """Lo que el objeto hace sonar al moverse (`suena` de objeto.json): el latido, un perno que cae."""
        for s in self.o.get("suena") or []:
            ks = self.vars[s["con"]]
            for (f0, v0, *_), (f1, v1, *_) in zip(ks, ks[1:]):
                if v1 <= v0:
                    continue
                n = math.ceil(v0 - s["en"])
                while (v := n + s["en"]) < v1:
                    self.golpes.append(((f0 + (f1 - f0) * (v - v0) / (v1 - v0)) / FPS, s["golpe"], s.get("volumen", 0.1)))
                    n += 1

    @staticmethod
    def donde(p: dict) -> str:
        return f"momento {p['momento'] + 1}" + (f", paso {p['paso']}" if p["paso"] else "")

    def subtitulos(self, subs: list) -> None:
        x, ancho, tam, _ = self.m.subtitulo
        fuente = self.letra["texto"]
        util = ancho + 120
        estilo = {"palabras": 5 if self.v else 8, "archivo": letras.ARCHIVO[fuente], "tam_v": tam / util, "tam_h": tam / util}
        # Se decide por frases enteras: callar solo unas líneas dejaría la frase cortada para quien lee sin sonido.
        van = [f for f in frases(subs) if not repite([w for _, _, w in f], F(f[0][0]), F(f[-1][1]), self.dichos)]
        for g in (g for f in van for g in grupos_de_lineas(f, estilo, util, util * 2 if self.v else util // 2)):
            ps = [(a, b, linea(w)) for a, b, w in g if linea(w)]
            if not ps or F(ps[-1][1]) <= F(ps[0][0]):
                continue
            f0, f1 = F(ps[0][0]), F(ps[-1][1])
            trozos = [(F(a) - f0, max(F(b) - f0, F(a) - f0 + 1)) for a, b, _ in ps]
            spans = " ".join(f'<span class="w" data-t="{a} {b}">{esc(w)}</span>' for (a, b), (_, _, w) in zip(trozos, ps))
            self.capa(f0, min(f1, self.fin), f'<div class="pd-karaoke" style="left:{x}px;width:{ancho}px;top:{self.m.y_subtitulo}px;font-size:{tam}px"{d.caja(ancho, tam, letras.EM[fuente])}>{spans}</div>', "subtitulo", 60)

    # ---- Todo junto.

    def componer(self, subs: list) -> Hecho:
        self.rotulos, self.huecos = None, {}
        self.planear()
        plan = {"ancho": self.m.ancho, "alto": self.m.alto, "fps": FPS, "vars": self.vars, "canales": self.canales, "cortes": self.cortes, "variantes": self.variantes, "planos": self.planos}
        self.rotulos_a_capas(plan)
        self.capa(0, self.fin, '<i class="pd-velo pd-abajo"></i>', "adorno", 4)
        self.subtitulos(subs)
        self.suenan()
        for c in self.clips:
            if c["f1"] >= self.fin:
                c["f1"] = self.fin
        momentos = self.l["momentos"]
        empieza = [next(p["f0"] for p in self.pasos if p["momento"] == k) for k in range(len(momentos))] + [self.fin]
        escenas = [{"nombre": f"{k + 1:02d}-{mo['tipo']}", "f0": a, "f1": b} for k, (mo, a, b) in enumerate(zip(momentos, empieza, empieza[1:]))]
        titulo = titulo_portada(self.l["doc"]["portada_titulo"])
        edicion = {"titulo": titulo, "fps": FPS, "ancho": self.m.ancho, "alto": self.m.alto, "duracion": self.fin, "css": (SKILL / "assets" / "tokens.css").read_text(encoding="utf-8"),
                   "clips": self.clips, "videos": [], "escenas": escenas, "audio": None, "aspecto": self.l["aspecto"], "escenario": self.l["escenario"], "idioma": self.l["idioma"],
                   "dentro": plan, "portada": self.portada(titulo, empieza)}
        return Hecho(edicion, sorted(self.golpes), self.fallos)

    def portada(self, titulo: str, empieza: list[int]) -> dict:
        """La portada: el objeto abierto, en el momento que mejor lo enseña, con el título encima (o al lado, en horizontal)."""
        orden = ("corte", "abierto", "flujo", "mecanismo", "cambio", "detalle", "escala", "entero")
        mos = self.l["momentos"]
        k = min(range(len(mos)), key=lambda i: orden.index(mos[i]["tipo"]) if mos[i]["tipo"] in orden else 99)
        primero = next(p for p in self.pasos if p["momento"] == k)
        fuera = {"f": max(primero["f0"], primero["f1"] - 4)}
        # En vertical se ve entera y, en la cuadrícula del perfil, recortada: el título va en la zona que queda en las dos.
        for clave, (ancho, alto, tope, renglones) in {"v": (740, 480, 230, 3), "h": (640, 560, 190, 4)}.items():
            van = [x for n in range(1, renglones + 1) if (x := letras.cabe(titulo, ancho, min(tope, alto // n), self.letra["titulo"], n, 0.35))[2]]
            t, r, _ = max(van, key=lambda x: x[0]) if van else letras.cabe(titulo, ancho, alto // 5, self.letra["titulo"], 5, 0.4)
            fuera[clave] = {"tam": t, "renglones": r}
        return fuera


def componer(leido: dict, cajas: dict, escenas: list[dict], subs: list, total: float, casa: Path | None = None) -> Hecho:
    """`casa`: el `public/` del proyecto, con las mallas; sin ella, cada pieza es su caja."""
    return _Director(leido, cajas, escenas, total, casa).componer(subs)
