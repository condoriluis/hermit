"""afirma.py — un `publicidad.json` con `planos`, comprobado entero sin red, sin voz y en un momento.

    leido = revisar(proyecto, datos, marca, formato)       # {"errores", "avisos", "imagenes", "dura"}
    malos, avisos = con_la_voz(planos, total, dura)        # cuando ya hay voz: lo que dura y el ritmo

Mira cuatro cosas: que el anuncio esté bien escrito, que su dirección tenga lo que la hace esa dirección, que dure lo que se pidió
y que todo lo que afirma —un precio, una rebaja, una fecha, un «número uno», lo que dice una persona— esté en
`fuentes/investigacion.md`. Lo que no, para.
"""
import re
import sys
from datetime import date
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent.parent / "components"))  # al final: esto lo importa rodar.py
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
import fijos  # noqa: E402
import hechos  # noqa: E402
import monetizar  # noqa: E402
import variedad  # noqa: E402
from aspecto import DIRECCIONES  # noqa: E402
from bancos import es_local, revisar_item  # noqa: E402
from capitulos import guion_mal, rango, voz_mal  # noqa: E402
from iconos import ICONOS  # noqa: E402
from momentos import anclar, palabras_de, texto_guion  # noqa: E402
from reparto import fotos_de, puntos  # noqa: E402

# Lo que dura un anuncio, en segundos, si el usuario no pidió otra cosa.
DURA = {"vertical": (12, 45), "horizontal": (12, 60)}
SONIDOS = ("voz", "ambos", "musica")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
COMUNES = {"ve", "palabra", "t", "vez", "entra", "titular", "resalta", "apoyo", "hecho", "sitio"}
# Lo que lleva cada tratamiento además de lo común; lo primero, lo que no puede faltar.
SUYO = {
    "producto": ((), ("foto", "otros", "aire", "cae")),
    "detalle": ((), ("foto", "foco", "abarca", "aire")),
    "pantalla": (("pantallas",), ("aparato",)),
    "antes_despues": (("foto_antes", "foto_despues", "hecho"), ()),
    "beneficios": (("lista",), ("foto", "pantalla", "aparato")),
    "testimonio": (("cita", "quien", "permiso", "hecho"), ("foto", "foco", "pagado")),
    "precio": (("precio", "hecho"), ("antes", "rebaja", "hasta", "condiciones", "foto")),
    "cifra": (("cifra", "que", "hecho"), ("fuente", "parte", "foto")),
    "escena": ((), ("foto", "clip", "desde", "velocidad", "foco")),
    "letras": (("texto",), ("foto",)),
    "cierre": ((), ("foto", "otros", "pantalla", "aparato", "fecha")),
}
# Cuánto cabe en pantalla y aún se lee de un vistazo, en letras.
CABE = {"titular": 44, "apoyo": 60, "texto": 22, "cita": 150, "precio": 11, "antes": 11, "rebaja": 9, "condiciones": 44, "cifra": 9, "que": 48, "fuente": 60, "fecha": 30}
# Lo que hace a cada dirección esa y no otra.
PIDE = {
    "premium": (lambda ves: ves.count("detalle") >= 2, "la dirección premium se acerca al producto: lleva dos `detalle` o más"),
    "tienda": (lambda ves: "precio" in ves, "la dirección tienda va de una oferta: le falta su `precio`"),
    "app": (lambda ves: "pantalla" in ves, "la dirección app enseña cómo se usa: le falta un `pantalla`"),
    "testimonio": (lambda ves: "testimonio" in ves, "la dirección testimonio la cuenta alguien: le falta su `testimonio`"),
    "lanzamiento": (lambda ves: ves[0] in ("producto", "escena", "detalle") and "letras" in ves, "la dirección lanzamiento descubre algo: abre con el producto y lo nombra con unas `letras`"),
}
MINIMO = {"tienda": 3, "testimonio": 3}
CON_PRODUCTO = ("producto", "detalle", "beneficios", "precio", "cifra", "letras")
# Lo que no se dice sin que la investigación lo diga igual: cada familia, en español y en inglés.
FUERTES = {
    "que es el primero": r"\b(?:n[uú]mero uno|n\.?\s?[ºo°] ?1\b|#1\b|number one|no\. ?1\b|l[ií]der(?:es)?\b|leading\b)",
    "que es lo mejor": r"\b(?:(?:el|la|lo|los|las) (?:mejor|mejores)\b|the best\b|mejor que\b|better than\b)",
    "que es lo más": r"\b(?:el|la|lo|los|las) (?:\w+ )?m[aá]s \w+ (?:del|de la|de) (?:mundo|mercado|pa[ií]s|ciudad|todos|todas|espa[ñn]a|am[eé]rica)\b|\bthe \w+est\b|\bthe most \w+\b",
    "que gana a los demás": r"\bque (?:la competencia|ning[uú]n\w*|cualquier\w*|las dem[aá]s|los dem[aá]s|nadie)\b|\bthan (?:any|other|the competition)\b",
    "que es el único": r"\b(?:el|la|los|las) [uú]nic[oa]s?\b|\bthe only\b",
    "que es gratis": r"\b(?:gratis|gratuit[oa]s?|free)\b(?!\s+(?:from|of)\b)",
    "que está garantizado": r"\b(?:garantizad[oa]s?|garantiza\w*|garant[ií]as?|guarantee\w*)\b",
    "que está demostrado": r"\b(?:demostrad[oa]s?|probad[oa] cient[ií]\w+|cl[ií]nicamente|cient[ií]ficamente|clinically|scientifically|proven)\b",
    "quién lo recomienda": r"\b(?:recomendad[oa]s? por|avalad[oa]s? por|aprobad[oa]s? por|recommended by|approved by)\b",
    "cuánto menos, o cuánto más": r"\b(?:mitad de precio|la mitad|el doble|el triple|half (?:the )?price|half off|twice|double|dos por uno)\b|\b[23] ?x ?[12]\b",
    "que se acaba": r"\b(?:[uú]ltim[oa]s (?:unidades|plazas|d[ií]as|horas)|solo hoy|quedan pocas|quedan pocos|only today|last (?:units|days|hours)|while stocks last|hasta agotar)\b",
    "que no hay riesgo": r"\b(?:sin riesgos?|risk[- ]free|100 ?% \w+)",
}


def _num(texto: str) -> float | None:
    """El número de un precio: «1.299,90 €» es 1299.9."""
    m = re.search(r"\d[\d.,\u00a0\u202f ]*", str(texto))
    if not m:
        return None
    s = re.sub(r"[\u00a0\u202f ]", "", m[0]).rstrip(".,")
    corte = max(s.rfind("."), s.rfind(","))
    if corte >= 0 and len(s) - corte - 1 != 3:
        s = re.sub(r"[.,]", "", s[:corte]) + "." + s[corte + 1:]
    else:
        s = re.sub(r"[.,]", "", s)
    return float(s)


def _moneda(texto: str) -> str:
    return " ".join(re.sub(r"[\d.,\s\u00a0\u202f-]", " ", str(texto)).split()).lower()


def _iso(x) -> date | None:
    try:
        return date.fromisoformat(str(x))
    except ValueError:
        return None


def _punto(x) -> bool:
    return isinstance(x, list) and len(x) >= 2 and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in x) and all(0 <= v <= 1 for v in x[:2])


# ---------- Cómo está escrito ----------

def _la_marca(proyecto: Path, marca: dict) -> tuple[list[str], list[str]]:
    malos = [f"marca.json: falta `{c}`{para}" for c, para in (("nombre", ""), ("eslogan", ", lo que promete en una línea"), ("cta", ", la única cosa que hay que hacer")) if not str(marca.get(c) or "").strip()]
    if not HEX.match(str(marca.get("color") or "")):
        malos.append('marca.json: `color` es el de la marca, como "#1f6b3f": de él sale el plató')
    if marca.get("color2") is not None and not HEX.match(str(marca["color2"])):
        malos.append("marca.json: `color2` es un color #RRGGBB o se quita")
    for c, n in (("eslogan", 40), ("cta", 24), ("sitio", 34)):
        if len(str(marca.get(c) or "")) > n:
            malos.append(f"marca.json: `{c}` pasa de {n} letras: así no se lee en la firma")
    letra = marca.get("letra")
    if letra and (Path(letra).suffix.lower() not in (".ttf", ".otf", ".woff2") or not (proyecto / letra).is_file()):
        malos.append(f"marca.json: `letra` ({letra}) es un ttf, otf o woff2 del proyecto")
    return malos, [] if marca.get("logo") else ["marca.json no trae `logo`: la firma lleva el nombre en letras. Si la marca tiene logo, pídeselo al usuario"]


def _los_planos(proyecto: Path, datos: dict, musica: bool) -> list[str]:
    malos, planos = [], datos["planos"]
    producto = datos.get("producto") or {}
    for k, p in enumerate(planos):
        que = f"plano {k + 1}"
        if not isinstance(p, dict) or p.get("ve") not in SUYO:
            malos.append(f"{que}: `ve` es uno de {', '.join(SUYO)}")
            continue
        ve = p["ve"]
        que = f"{que} ({ve})"
        hacen, pueden = SUYO[ve]
        malos += [f"{que}: falta `{c}`" for c in hacen if not p.get(c)]
        if sobran := set(p) - COMUNES - set(hacen) - set(pueden):
            malos.append(f"{que}: clave(s) que no van: {', '.join(sorted(sobran))}")
        malos += [f"{que}: `{c}` pasa de {n} letras: no se lee de un vistazo" for c, n in CABE.items() if len(str(p.get(c) or "")) > n]
        if musica and not isinstance(p.get("t"), (int, float)):
            malos.append(f"{que}: con `sonido: musica`, falta `t`, el segundo en que entra")
        if not musica and not str(p.get("palabra") or "").strip():
            malos.append(f"{que}: falta `palabra`, las palabras del guion donde entra")
        if ve in CON_PRODUCTO and not (p.get("foto") or p.get("pantalla") or producto.get("foto")):
            malos.append(f"{que}: no hay qué enseñar: pon `producto.foto`" + (" o su `pantalla`" if ve == "beneficios" else " o su `foto`"))
        if ve == "escena" and bool(p.get("foto")) == bool(p.get("clip")):
            malos.append(f"{que}: lleva una `foto` o un `clip`")
        if ve == "detalle" and p.get("abarca") is not None and not (isinstance(p["abarca"], (int, float)) and .2 <= p["abarca"] <= 1.6):
            malos.append(f"{que}: `abarca` va de 0.2 a 1.6 anchos del producto")
        if p.get("aire") not in (None, "frio", "vapor"):
            malos.append(f'{que}: `aire` es "frio" (la niebla de lo helado) o "vapor" (el de lo caliente)')
        if p.get("foco") is not None and not _punto(p["foco"]) and not (ve == "detalle" and isinstance(p["foco"], list) and p["foco"] and all(map(_punto, p["foco"]))):
            malos.append(f"{que}: `foco` es [x, y], de 0 a 1 en la foto; en un `detalle`, también una lista de ellos")
        for clave, cuantas in (("lista", (2, 4)), ("pantallas", (1, 4))):
            cosas = p.get(clave)
            if cosas is None:
                continue
            if not isinstance(cosas, list) or not cuantas[0] <= len(cosas) <= cuantas[1] or not all(isinstance(x, dict) for x in cosas):
                malos.append(f"{que}: `{clave}` lleva de {cuantas[0]} a {cuantas[1]} cosas")
                p[clave] = []
                continue
            for j, x in enumerate(cosas):
                if clave == "lista":
                    if not str(x.get("texto") or "").strip() or len(x["texto"]) > 36:
                        malos.append(f"{que}: el `texto` {j + 1} de la lista va de 1 a 36 letras")
                    if x.get("icono") not in ICONOS:
                        malos.append(f"{que}: el `icono` {j + 1} de la lista es uno de {', '.join(ICONOS)}")
                else:
                    if not x.get("foto"):
                        malos.append(f"{que}: a la pantalla {j + 1} le falta su `foto`")
                    malos += [f"{que}: `{c}` de la pantalla {j + 1} es [x, y{', escala' if c == 'acerca' else ''}], de 0 a 1 en la pantalla" for c in ("toca", "acerca") if x.get(c) is not None and not _punto(x[c])]
        if ve == "testimonio" and p.get("quien") and not (isinstance(p["quien"], dict) and str(p["quien"].get("nombre") or "").strip()):
            malos.append(f"{que}: `quien` es {{\"nombre\", \"que\"}}: sin nombre no es un testimonio")
        if p.get("pagado") not in (None, True, False):
            malos.append(f"{que}: `pagado` es true si a esa persona se le pagó o se le regaló el producto: sale escrito")
        if ve == "cifra" and p.get("parte") is True and "%" not in str(p.get("cifra")):
            malos.append(f"{que}: `parte: true` dibuja un porcentaje, y la cifra no lo es; o di qué parte es, de 0 a 1")
        for papel, item in fotos_de(datos, p) if not any(m.startswith(que) and "`foto`" in m for m in malos) else []:
            revisar_item(proyecto, f"{que}, {papel}", item, malos)
    return malos


def _anatomia(datos: dict) -> list[str]:
    ves = [p["ve"] for p in datos["planos"]]
    malos = []
    if not 3 <= len(ves) <= 16:
        malos.append(f"tiene {len(ves)} planos: un anuncio lleva de 3 a 16")
    if ves[-1] != "cierre" or "cierre" in ves[:-1]:
        malos.append("acaba en un `cierre`, y solo uno: la marca, lo que promete y una cosa que hacer")
    if ves[0] in ("cierre", "letras", "beneficios"):
        malos.append(f"abre con `{ves[0]}`: los dos primeros segundos enseñan el producto, la pantalla, la persona o el cambio")
    uno = datos["planos"][0]
    if ves[0] != "testimonio" and not uno.get("titular"):
        malos.append("el plano 1 no tiene `titular`: sin sonido no se sabe de qué va")
    if len(palabras_de(str(uno.get("titular") or ""))) > 8:
        malos.append("el `titular` del plano 1 pasa de 8 palabras: se lee en dos segundos")
    d = datos["direccion"]
    if not PIDE[d][0](ves):
        malos.append(PIDE[d][1])
    ques = [f"plano {k + 1}" for k in range(len(ves))]
    # Dos pantallas seguidas son dos pasos de lo mismo, y dos detalles, dos sitios: valen si lo que se ve cambia.
    vistas = [v if v not in ("pantalla", "detalle", "escena") else f"{v} de {[next(iter(i.values())) for _, i in fotos_de(datos, p)]}{p.get('foco')}" for v, p in zip(ves, datos["planos"])]
    malos += list(variedad.seguidos(vistas, ques).values())
    return malos + variedad.pocos(ves, MINIMO.get(d, 4), "este anuncio")


# ---------- Lo que afirma ----------

def pantalla_de(datos: dict, marca: dict) -> list[dict]:
    """Todo lo que sale escrito, para `hechos.revisar`: cada plano con sus textos, su hecho y de quién es su imagen."""
    fuera = []
    for k, p in enumerate(datos["planos"]):
        ve, q = p["ve"], p.get("quien") or {}
        textos = [p.get(c) for c in ("titular", "apoyo", "texto", "precio", "antes", "rebaja", "condiciones", "fecha")]
        textos += [f"{p['cifra']} {p.get('que', '')}"] if p.get("cifra") else []
        textos += [x["texto"] for x in p.get("lista") or []]
        if d := _iso(p.get("hasta")):
            textos.append(fijos.hasta(p["hasta"]) + f" de {d.year}")
        if ve == "cierre":
            textos += [marca.get("eslogan"), marca.get("cta")]
        item = {"que": f"plano {k + 1} ({ve})", "textos": [str(t) for t in textos if t], "hecho": p.get("hecho"),
                "pide": 1 if ve in ("precio", "cifra", "testimonio", "antes_despues") else 0,
                "imagen": [r for _, i in fotos_de(datos, p) for r in [next(iter(i.values()))] if es_local(r)]}
        if ve == "testimonio":
            item["citas"] = {"la `cita`": p.get("cita")}
            item["nombres"] = {f"«{v}»": v for v in (q.get("nombre"), q.get("que")) if v}
        if p.get("fuente"):
            item["nombres"] = {f"la fuente «{p['fuente']}»": [t.strip() for t in re.split(r"[,·;]", p["fuente"])]}
        if p.get("palabra"):
            item |= {c: p[c] for c in ("palabra", "vez") if p.get(c)}
        fuera.append(item)
    if t := (datos.get("portada") or {}).get("titular"):
        fuera.append({"que": "la portada", "textos": [t], "hecho": (datos["portada"]).get("hecho")})
    return fuera


def fuertes(texto: str, respaldo: str) -> list[str]:
    """Lo que `texto` afirma con una palabra fuerte y `respaldo` no: «gratis», «el número uno», «garantizado»."""
    return [f"«{m[0].strip()}»: ningún hecho dice {que}" for que, como in FUERTES.items() if (m := re.search(como, texto, re.I)) and not re.search(como, respaldo, re.I)]


def _la_oferta(k: int, p: dict, hoy: date) -> list[str]:
    """Que un precio, el de antes, la rebaja y la fecha digan lo mismo."""
    que, malos = f"plano {k + 1} ({p['ve']})", []
    ahora, antes = _num(p.get("precio")) if p.get("precio") else None, _num(p.get("antes")) if p.get("antes") else None
    if p.get("precio") and ahora is None and not re.search(FUERTES["que es gratis"], p["precio"], re.I):
        malos.append(f"{que}: `precio` no es un precio: «{p['precio']}»")
    if p.get("antes"):
        if antes is None or ahora is None or antes <= ahora:
            malos.append(f"{que}: `antes` ({p['antes']}) no es más que `precio` ({p.get('precio')})")
        elif _moneda(p["antes"]) != _moneda(p["precio"]):
            malos.append(f"{que}: `antes` y `precio` no van en la misma moneda")
    if p.get("rebaja"):
        r = _num(p["rebaja"])
        if antes and ahora is not None and r is not None and antes > ahora:
            sale = (1 - ahora / antes) * 100 if "%" in p["rebaja"] else antes - ahora
            if abs(sale - r) > .6:
                malos.append(f"{que}: de {p['antes']} a {p['precio']} no va «{p['rebaja']}»: {'son un ' if '%' in p['rebaja'] else 'es '}{sale:.4g}{' %' if '%' in p['rebaja'] else ''}")
        elif not antes:
            malos.append(f"{que}: `rebaja` pide el precio de `antes`")
    if p.get("hasta") is not None:
        d = _iso(p["hasta"])
        if not d:
            malos.append(f"{que}: `hasta` es una fecha como 2027-01-31")
        elif d < hoy:
            malos.append(f"{que}: la oferta acabó el {fijos.fecha(p['hasta'])} de {d.year}")
    return malos


def revisar(proyecto: Path, datos: dict, marca: dict, formato: str, hoy: date | None = None) -> dict:
    """Todo lo que se puede saber sin voz. `errores` para; `avisos`, no."""
    proyecto, hoy = Path(proyecto), hoy or date.today()
    fuera = {"errores": [], "avisos": [], "imagenes": {}, "dura": DURA[formato]}
    malos = fuera["errores"]
    if datos.get("direccion") not in DIRECCIONES:
        malos.append(f"`direccion` es una de {', '.join(DIRECCIONES)}")
    if datos.get("escenas"):
        malos.append("lleva `planos` o `escenas`, no los dos: `planos` es lo de ahora")
    sonido = datos.get("sonido", "voz")
    if sonido not in SONIDOS:
        malos.append(f"`sonido` es {', '.join(SONIDOS)}")
    if datos.get("idioma", "es") not in ("es", "en"):
        malos.append('`idioma` es "es" o "en"')
    if not str(datos.get("titulo") or "").strip():
        malos.append("falta `titulo`")
    producto = datos.get("producto")
    if producto is not None and not isinstance(producto, dict):
        malos.append("`producto` es {\"foto\", \"focos\", \"aparato\"}")
    elif (producto or {}).get("aparato") not in (None, "telefono", "navegador"):
        malos.append('`producto.aparato` es "telefono" o "navegador"')
    elif not all(_punto(f) for f in (producto or {}).get("focos") or []):
        malos.append("`producto.focos` son puntos [x, y], de 0 a 1 en el producto")
    planos = datos.get("planos")
    if not isinstance(planos, list) or not planos:
        malos.append("faltan los `planos`")
    d = datos.get("dura")
    if isinstance(d, list) and len(d) == 2 and all(isinstance(x, (int, float)) for x in d) and 0 < d[0] < d[1]:
        fuera["dura"] = tuple(d)
    elif d is not None and not (isinstance(d, (int, float)) and not isinstance(d, bool) and d > 0):
        malos.append("`dura` son los segundos que pidió el usuario: un número, o de cuánto a cuánto, [15, 20]")
    else:
        fuera["dura"] = rango(datos, formato, DURA)
    malos += monetizar.mal_escrito(datos)
    if datos.get("monetizar") is True and d is None:
        fuera["dura"] = monetizar.SEGUNDOS
    if malos:
        return fuera
    musica = sonido == "musica"
    malos += _los_planos(proyecto, datos, musica)
    de_marca, avisos = _la_marca(proyecto, marca)
    malos += de_marca
    fuera["avisos"] += avisos
    if malos:
        return fuera
    malos += _anatomia(datos)
    guion = "" if musica else texto_guion(proyecto)
    if musica:
        ts = [p["t"] for p in planos]
        if ts[0] != 0 or any(b - a < .4 for a, b in zip(ts, ts[1:])):
            malos.append("los `t` empiezan en 0 y van en orden")
        if fuera["dura"][0] > ts[-1] + 12 or fuera["dura"][1] < ts[-1] + 1:
            malos.append(f"el cierre entra en {ts[-1]:g} s y el anuncio dura de {fuera['dura'][0]:.0f} a {fuera['dura'][1]:.0f}")
    else:
        dichas = palabras_de(guion)
        malos += [m.replace("momento", "entrada") for m in anclar(puntos(planos), dichas, "el guion")[1]]
        malos += guion_mal(len(dichas), fuera["dura"], "el anuncio")
    for k, p in enumerate(planos):
        malos += _la_oferta(k, p, hoy)
        if p["ve"] == "precio" and (p.get("antes") or p.get("rebaja")) and not p.get("hasta"):
            fuera["avisos"].append(f"plano {k + 1} (precio): una rebaja sin `hasta`: si tiene fecha de fin, dila")
    if not any(m.startswith("entrada") for m in malos):
        # Sin la marca de `preparar`, `exige` también es sí: un anuncio con `planos` siempre pide sus hechos.
        r = hechos.revisar(proyecto, guion, pantalla_de(datos, marca), exige=True)
        malos += r.errores
        fuera["imagenes"] = r.imagenes
        todo = " · ".join(h.texto for h in r.hechos.values())
        for item in pantalla_de(datos, marca):
            ids = [item["hecho"]] if isinstance(item.get("hecho"), str) else item.get("hecho") or []
            suyo = " · ".join(r.hechos[i].texto for i in ids if i in r.hechos)
            malos += [f"{item['que']}: {m}" + ("" if suyo else " (di su `hecho`)") for m in fuertes(" · ".join(item["textos"]), suyo)]
        malos += [f"guion.md dice {m}" for m in fuertes(guion, todo)]
    fuera["avisos"] += variedad.avisos(proyecto, "publicidad.json", huella, {"direccion": tuple(DIRECCIONES)})
    return fuera


def huella(datos: dict) -> dict:
    return {"aspecto": datos["direccion"], "orden": [p["ve"] for p in datos["planos"]]}


def con_la_voz(planos: list[dict], total: float, dura: tuple[float, float], cola: float = 0.0) -> tuple[list[str], list[str]]:
    """Con los segundos de verdad (`anuncio.cronometrar`): si dura lo que se pidió, y si algo va muy deprisa o se para."""
    avisos = []
    for k, p in enumerate(planos):
        que, largo = f"plano {k + 1} ({p['ve']})", p["corte"] - p["t0"]
        if largo < .9 and p["ve"] != "letras":
            avisos.append(f"{que}: dura {largo:.1f} s y no da tiempo a verlo: júntalo con el de al lado o di algo más ahí")
        if largo > 9:
            avisos.append(f"{que}: dura {largo:.0f} s: pártelo en dos")
        if not p.get("titular") and p.get("t_entra", 0) - p["t0"] > 1.6 and p["ve"] in ("cifra", "precio"):
            avisos.append(f"{que}: lo suyo tarda {p['t_entra'] - p['t0']:.1f} s en decirse y mientras no hay nada que leer: ponle un `titular`")
    return voz_mal(total - cola, dura, "el anuncio"), avisos
