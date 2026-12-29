"""
Mira el plan de un short antes de dibujarlo: lo que se puede saber leyendo su ficha, sin render.

    python -B -X utf8 <skill>/scripts/plan.py [--render]      (desde la raíz del proyecto)

Lo corren solos `npm run revisar` y el render (`final.py`, con `--render`). Para, y dice qué cambiar, si:

- un plano repite otro: el mismo lugar, el mismo sujeto (dos puntos a menos de 60 cm son uno), el mismo tipo y el mismo
  ángulo. Volver a un lugar está bien: con otro tipo o desde otro ángulo. Solo el último puede ser igual al primero;
- dos planos seguidos llevan el mismo tipo y el mismo ángulo;
- hay menos lugares, planos o encuadres de los que pide lo que dura, o un plano dura demasiado;
- la cámara pasa por donde no hay nadie: un momento sin sujeto más largo que un cambio de plano, o al empezar una frase;
- falta el aspecto o la melodía, o la melodía que hay no es la que dice la ficha;
- algo que se dice o se lee no está en `fuentes/investigacion.md` (`hechos.py` de video-base). Con `ficcion: true`, no se
  piden fuentes y `descripcion.md` tiene que decir que es ficción;
- con `monetizar: true`, el video no dura de 65 a 90 s (`monetizar.py` de video-base).

Avisa, sin parar, si un plano `general` no lleva a nadie, si se parece a los videos de al lado, si los planos duran todos lo mismo, si hay cifras escritas con
palabras o si sale un perro o un gato que ni el guion ni el encargo nombran. En un proyecto de antes (sin la marca de `nuevo.py`) todo son avisos. Deja `plan.json`: cómo es este video, para
que los de al lado se comparen con él.
"""

import hashlib
import json
import math
import re
import statistics
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL / "plantilla" / "tools"))
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
sys.path.insert(0, str(SKILL / "scripts"))
import hechos  # noqa: E402
import monetizar  # noqa: E402
import variedad  # noqa: E402
from disco import guardar_json  # noqa: E402
from leer_video import leer  # noqa: E402
from melodias import MELODIAS  # noqa: E402
from momentos import palabras_de, texto_guion  # noqa: E402
from plantilla import renombrar  # noqa: E402

MUSICAS = ("marimba", *MELODIAS)
CERCA = 0.6  # metros: dos puntos más juntos que esto son la misma imagen
LARGO = 5.0  # lo más que se queda un plano
MEDIA = 3.2  # un plano nuevo, de media, cada tanto como mucho
CORTO = 0.8  # menos que esto entre dos lugares es una mancha: la cámara no llega


def lugares_para(dura: float) -> int:
    return 1 if dura <= 25 else 2 if dura <= 60 else 3


def planos_para(dura: float) -> int:
    return max(3, math.ceil(dura / MEDIA))


def encuadres_para(dura: float) -> int:
    return 3 if dura <= 25 else 6


def seg(t: float) -> str:
    return f"{t:.1f} s"


class Plano:
    """Un plano de la ficha con lo que hace falta para compararlo."""

    def __init__(self, n: int, p: dict, hasta: float, puntos: dict):
        self.n, self.t, self.hasta, self.hecho = n, float(p["t"]), hasta, p.get("hecho")
        self.libre = "libre" in p
        self.sala = "mapa" if self.libre else p["sala"]
        self.sujeto = "mapa" if self.libre else p["sujeto"]
        self.con = None if self.libre else p.get("con")
        self.tipo = "mapa" if self.libre else p["tipo"]
        self.angulo = "" if self.libre else p.get("angulo") or "frente"
        self.punto = None if self.libre or self.con else puntos.get((self.sala, self.sujeto))

    @property
    def encuadre(self) -> str:
        return " ".join(filter(None, (self.tipo, self.angulo)))

    @property
    def nombre(self) -> str:
        return f"el plano {self.n} ({seg(self.t)}: {self.sujeto}{f' con {self.con}' if self.con else ''}, {self.encuadre})"

    def igual(self, otro: "Plano") -> bool:
        if (self.sala, self.encuadre) != (otro.sala, otro.encuadre):
            return False
        if {self.sujeto, self.con} == {otro.sujeto, otro.con}:
            return True
        return bool(self.punto and otro.punto and math.dist(self.punto, otro.punto) < CERCA)


def puntos_de(plan: dict) -> dict:
    """Dónde está cada punto de cámara que no es un actor, por su sala y su nombre."""
    ficha, lugares = plan["ficha"], plan["lugares"]
    fuera = {(d["sala"], n): p["p"] for d in lugares.values() for n, p in d["puntos"].items()}
    for n, p in (ficha.get("puntos") or {}).items():
        lugar = p.get("lugar") or ficha["lugar"]
        fuera[(lugares.get(lugar, {}).get("sala", lugar), n)] = p["p"]
    return fuera


def de_los_planos(planos: list[Plano], dura: float) -> tuple[list[str], list[str]]:
    """Lo que falla de los planos, y lo que solo se avisa."""
    if not planos:
        return ["la ficha no tiene planos"], []
    errores, avisos = [], []
    if planos[0].t > 0:
        errores.append(f"el primer plano entra en {seg(planos[0].t)}: tiene que entrar en 0")
    for a, b in zip(planos, planos[1:]):
        if b.t <= a.t:
            errores.append(f"{b.nombre} va antes o a la vez que {a.nombre}: los planos van en orden")
    if errores:
        return errores, avisos
    repetidos = set()
    for i, p in enumerate(planos):
        antes = next((q for q in planos[:i] if q.igual(p)), None)
        if antes and not (p is planos[-1] and antes is planos[0]):
            repetidos.add(p.n)
            errores.append(f"{p.nombre} repite {antes.nombre}: cambia su `angulo` o su `tipo`, o mira otra cosa del lugar")
    seguidos = variedad.seguidos([p.encuadre for p in planos])
    for i in seguidos:
        if planos[i].n not in repetidos:
            errores.append(f"{planos[i].nombre} lleva el mismo tipo y el mismo ángulo que el anterior: cambia uno de los dos")
    hay = len({p.sala for p in planos if not p.libre})
    if hay < (pide := lugares_para(dura)):
        errores.append(f"pasa en {hay} lugar{'es' if hay != 1 else ''} y dura {seg(dura)}: lleva {pide} o más (LUGARES.md)")
    if len(planos) < (pide := planos_para(dura)):
        errores.append(f"tiene {len(planos)} planos y dura {seg(dura)}: lleva {pide} o más, uno por frase o cosa que se nombra")
    encuadres = {p.encuadre for p in planos}
    if len(encuadres) < (pide := encuadres_para(dura)):
        errores.append(f"usa {len(encuadres)} encuadres ({', '.join(sorted(encuadres))}): lleva {pide} o más, entre tipos y ángulos")
    for p in planos:
        if p.hasta - p.t > LARGO + 0.05:
            errores.append(f"{p.nombre} se queda {seg(p.hasta - p.t)}: {seg(LARGO)} como mucho; pártelo donde la voz nombra otra cosa")
    for a, b in zip(planos, planos[1:]):
        if a.sala != b.sala and b.hasta - b.t < CORTO:
            avisos.append(f"{b.nombre} cambia de lugar y dura {seg(b.hasta - b.t)}: la cámara no llega a posarse; dale {seg(CORTO)} o más")
    duran = [p.hasta - p.t for p in planos]
    if len(duran) >= 8 and statistics.pstdev(duran) / statistics.fmean(duran) < 0.15:
        avisos.append(f"los planos duran casi lo mismo (unos {seg(statistics.fmean(duran))}): suena a metrónomo; que corten donde lo pide la frase")
    return errores, avisos


_UNO = r"(?:un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci\w+|veint\w+|treinta|cuarenta|" \
       r"cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|\w*cient[oa]s|quinient[oa]s|mil|y)"
_GRANDE = r"(?:cien|ciento|\w*cient[oa]s|quinient[oa]s|mil|millon|millones|billon|billones|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)"
_ONE = r"(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|and)"
_BIG = r"(?:hundred|thousand|million|billion|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)"


def de_la_camara(mirada: dict | None, planos: list[Plano]) -> tuple[list[str], list[str]]:
    """Los momentos en que no hay a quién mirar (`src/vacios.ts`, con la cámara de verdad y sin dibujar nada)."""
    if not mirada:
        return [], []
    if "falla" in mirada:
        return [], [f"no pude recorrer la cámara, así que nadie miró si pasa por donde no hay nadie: {mirada['falla']}"]
    errores = []
    for h in mirada["huecos"]:
        p = planos[h["plano"] - 1]
        cuando = ", justo cuando empieza a hablar" if h["frase"] else ""
        errores.append(f"de {h['a']:.2f} a {h['b']:.2f} s no hay nadie en el cuadro{cuando}, en {p.nombre}: ponle "
                       f"`entrada: \"corte\"`, y si aun así sale vacío, mira dónde está `{p.sujeto}` en ese segundo (sus `claves`)")
    if mirada.get("lejos"):
        p = planos[0]
        errores.append(f"el video abre de lejos: en {p.nombre} quien sale ocupa el {mirada['lejos']:.0%} del alto, y en el primer segundo "
                       "tiene que ocupar un tercio o más. Abre con su cara (`primer` o `medio`) y enseña el lugar después")
    avisos = [f"{planos[n - 1].nombre} enseña el lugar sin nadie {seg(planos[n - 1].hasta - planos[n - 1].t)}: mete en él a quien toca (`con`) o acórtalo"
              for n in mirada["postales"]]
    return errores, avisos


def en_palabras(guion: str) -> list[str]:
    """Las cifras escritas con palabras («doce mil», «mil novecientos»): la comprobación de los hechos solo ve las de cifras."""
    texto = " ".join(palabras_de(re.sub(r"[-–—]", " ", guion)))
    fuera = []
    for chica, grande in ((_UNO, _GRANDE), (_ONE, _BIG)):
        for m in re.finditer(rf"(?<!\S)(?<!\d )(?:{chica} )*{grande}(?: {chica}| {grande})*(?!\S)", texto):
            dice = re.sub(r"^(?:y|and) | (?:y|and|un|una|one)$", "", m[0])
            if dice not in ("mil", "ciento", "cien"):
                fuera.append(dice)
    return list(dict.fromkeys(fuera))


_MASCOTAS = {
    "perro": r"perr\w*|cachorr\w*|dogs?|pupp(?:y|ies)|hounds?|canin\w*",
    "gato": r"gat(?:o|a|os|as|it\w+)|minin\w*|felin\w*|cats?|kittens?|kitty",
}


def de_los_animales(animales: list[dict], guion: str) -> list[str]:
    """Un perro o un gato sale si la historia va de él o lo necesita: lo nombra la voz, o lo pide el encargo (`pedido`)."""
    dicho = " ".join(palabras_de(guion))
    fuera = []
    for a in animales:
        especie = a.get("tipo")
        if especie not in _MASCOTAS:
            continue
        suyo = palabras_de(a.get("nombre") or a["id"])
        cuales = rf"(?:{_MASCOTAS[especie]}|mascotas?|pets?{''.join('|' + re.escape(w) for w in suyo if len(w) > 2)})"
        if any(re.search(rf"\b{cuales}\b", t) for t in (dicho, " ".join(palabras_de(a.get("pedido") or "")))):
            continue
        fuera.append(f"sale un {especie} (`{a['id']}`) y el guion no lo nombra: un animal no va de adorno. Quítalo, o copia en su "
                     "`pedido` lo que dice el encargo de él")
    return fuera


def pantalla(ficha: dict, planos: list[Plano], palabras: list, salas: dict) -> list[dict]:
    """Lo que sale en pantalla con un hecho detrás: los planos que lo dicen y los letreros que escribe la ficha."""
    crudas = [w[0] for w in palabras]

    def dicho(desde: float, hasta: float) -> str:
        suyas = [i for i, w in enumerate(palabras) if desde <= w[1] < hasta]
        return hechos.oracion(crudas, suyas[0], suyas[-1] + 1) if suyas else ""

    fuera = [{"que": p.nombre, "hecho": p.hecho, "dicho": dicho(p.t, p.hasta)} for p in planos if p.hecho]
    for clave, v in (ficha.get("rotulos") or {}).items():
        texto = v if isinstance(v, str) else v.get("texto", "")
        if not texto.strip():
            continue
        sala = next((s for lugar, (s, ids) in salas.items() if clave in ids or clave in {f"{lugar}.{i}" for i in ids}), None)
        fuera.append({"que": f"el letrero `{clave}`", "textos": [texto.replace("\n", " ")],
                      "hecho": None if isinstance(v, str) else v.get("hecho"),
                      "dicho": " ".join(dicho(p.t, p.hasta) for p in planos if p.sala == sala)})
    return fuera


def de_los_hechos(raiz: Path, plan: dict, planos: list[Plano], guion: str, exige: bool) -> tuple[list[str], list[str]]:
    ficha = plan["ficha"]
    if ficha.get("ficcion"):
        dicho = raiz / "descripcion.md"
        texto = " ".join(palabras_de(dicho.read_text(encoding="utf-8-sig"))) if dicho.exists() else ""
        if re.search(r"\b(ficcion|inventad[oa]s?|fiction|fictional|made up)\b", texto):
            return [], []
        return ["la ficha dice `ficcion: true` y la descripción no lo cuenta: escribe `descripcion.md` y di ahí que es una historia de ficción"], []
    salas = {n: (d["sala"], set(d["rotulos"])) for n, d in plan["lugares"].items()}
    cosas = pantalla(ficha, planos, plan["palabras"], salas)
    r = hechos.revisar(raiz, guion, cosas, exige=exige)
    errores = list(r.errores)
    contados = {i for x in cosas for i in ([x["hecho"]] if isinstance(x["hecho"], str) else x["hecho"] or [])}
    for h in r.hechos.values():
        if (h.acusacion or h.viva) and h.id not in contados:
            que = "es una acusación" if h.acusacion else "habla de una persona viva"
            errores.append(f'{h.id} {que} y ningún plano dice que la cuenta: ponle `hecho: "{h.id}"` al plano donde se dice')
    avisos = list(r.avisos)
    if cifras := en_palabras(guion):
        avisos.append(f"el guion lleva cifras con palabras ({', '.join(cifras[:5])}): escríbelas con cifras; así, nadie comprobó de dónde salen")
    return errores, avisos


def de_la_musica(raiz: Path, ficha: dict, hay_voz: bool, dura: float, render: bool) -> tuple[list[str], list[str]]:
    pide = ficha.get("musica")
    if pide is None:
        return [f"falta `musica` en la ficha: {', '.join(MUSICAS)} (según el tono), o `false` si el usuario no la quiere"], []
    if pide is False:
        return [], []
    if pide not in MUSICAS:
        return [f"`musica` es {', '.join(MUSICAS)} o false, no «{pide}»"], []
    if not hay_voz:
        return [], []
    try:
        nombre, segundos = (raiz / "public" / "stickman" / "sonidos" / "musica.txt").read_text(encoding="utf-8").split()
        segundos = float(segundos)
    except (OSError, ValueError):
        nombre, segundos = "marimba", 0.0
    if nombre == pide and segundos >= dura - 0.1:
        return [], []
    que = f"musica.wav es «{nombre}» y la ficha pide «{pide}»" if nombre != pide else "musica.wav no llega al final de esta voz"
    return ([f"{que}: corre `npm run sonidos`"], []) if render else ([], [f"{que}: antes del render, `npm run sonidos`"])


def al_lado(raiz: Path, plan: dict, ejes: dict) -> list[str]:
    """En qué se parece a los últimos de la misma carpeta (`variedad.py`). El mismo video en el otro formato no cuenta."""
    def huella(datos: dict) -> dict:
        if datos["guion"] == plan["guion"] and datos["formato"] != plan["formato"]:
            raise ValueError("es este mismo video, en el otro formato")
        return {"aspecto": datos["aspecto"], "orden": datos["orden"]}

    return [a.replace('pon `"aspecto_fijo": true`', "pon `aspectoFijo: true` en la ficha") for a in variedad.avisos(raiz, "plan.json", huella, ejes)]


def revisar(raiz: Path, render: bool = False) -> tuple[list[str], list[str]]:
    """Lo que para y lo que avisa. Deja `plan.json` en un proyecto de ahora."""
    nacio = hechos.los_pide(raiz)
    d = leer(raiz, camara=nacio)
    plan = d["plan"]
    ficha, dura = plan["ficha"], d["duracion"] / d["fps"]
    crudos = plan["planos"]
    planos = [Plano(i + 1, p, float(crudos[i + 1]["t"]) if i + 1 < len(crudos) else dura, puntos_de(plan)) for i, p in enumerate(crudos)]
    guion = texto_guion(raiz) if (raiz / "guion.md").exists() else " ".join(w[0] for w in plan["palabras"])
    hay_voz = (raiz / "src" / "datos" / "voz.json").exists()

    errores, avisos = de_los_planos(planos, dura)
    if not ficha.get("aspecto"):
        errores.append(f"falta `aspecto` en la ficha: {', '.join(plan['aspectos'] or ['cuento'])}, el que pida el tema")
    for e, a in (de_la_musica(raiz, ficha, hay_voz, dura, render), de_los_hechos(raiz, plan, planos, guion, nacio), de_la_camara(plan.get("mirada"), planos)):
        errores, avisos = errores + e, avisos + a

    avisos += de_los_animales(plan.get("animales") or [], guion)

    vertical = d["alto"] > d["ancho"]
    if ficha.get("monetizar"):
        if hay_voz:
            if mal := monetizar.falla(dura + (monetizar.CUADRO if vertical else 0), "Con esta voz, el video"):
                errores.append(mal)
        else:
            monetizar.antes(len(palabras_de(guion)), None, portada=vertical)
    if not nacio:
        # De antes: se abre, se cambia y se dibuja como siempre.
        return [], [*avisos, *errores]

    suyo = {
        "guion": hashlib.sha1(" ".join(palabras_de(guion)).encode()).hexdigest()[:12],
        "formato": "vertical" if vertical else "horizontal", "dura": round(dura, 2),
        "aspecto": {"aspecto": ficha.get("aspecto") or "cuento", "musica": ficha.get("musica") or "ninguna"},
        "aspecto_fijo": ficha.get("aspectoFijo") is True, "monetizar": ficha.get("monetizar") is True,
        "lugares": list(dict.fromkeys(p.sala for p in planos)), "orden": [f"{p.sala} {p.encuadre}" for p in planos]}
    guardar_json(raiz / "plan.json", suyo, indent=2)
    ejes = {"aspecto": tuple(plan["aspectos"]), "musica": MUSICAS}
    return errores, avisos + al_lado(raiz, suyo, ejes)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    raiz = Path.cwd()
    if not (raiz / "src" / "ficha.ts").exists():
        sys.exit("Córrelo desde la raíz del proyecto (donde está src/ficha.ts).")
    renombrar(raiz)
    errores, avisos = revisar(raiz, "--render" in sys.argv[1:])
    for a in avisos:
        print(f"· Aviso: {a}")
    if errores:
        sys.exit(f"✗ El plan no pasa ({len(errores)}):\n  " + "\n  ".join(errores))
    print("✓ el plan pasa")


if __name__ == "__main__":
    main()
