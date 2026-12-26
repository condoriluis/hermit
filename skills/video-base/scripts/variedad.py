"""variedad.py — que un video no salga igual a los de al lado, ni a sí mismo: sus tratamientos (qué se ve en cada momento), su
aspecto, y los últimos videos del mismo estilo en la misma carpeta.

    ASPECTOS = {"letra": LETRAS, "color": COLORES}      # los ejes, con sus opciones; con uno solo, {"aspecto": (…)}

    def huella(datos):                                  # cómo es un video de este estilo, por su archivo de datos
        return {"aspecto": datos["aspecto"], "orden": [e["forma"] for e in datos["escenas"]]}

    errores += variedad.aspecto_mal(datos.get("aspecto"), ASPECTOS)
    errores += variedad.tratamientos(huella(datos)["orden"], minimo=4)
    for aviso in variedad.avisos(PROYECTO, "escenas.json", huella, ASPECTOS):
        print(f"· Aviso: {aviso}")

Los tratamientos paran: es un video que se repite. Los vecinos solo avisan. Si el usuario pidió ese aspecto, o el video es de una
serie que lo conserva, el archivo de datos lleva `"aspecto_fijo": true` y del aspecto no se dice nada; del orden y del arranque, sí.

Un vecino es otra carpeta al lado de la del video. Hermit da a cada card su carpeta de trabajo y dentro, a cada video, la suya (la
línea `Carpeta:`), también en un lote (`historia-0412-0930-03`) y en una serie, que no tiene carpeta propia: todos los videos de
una card son vecinos. Si dos cards comparten la carpeta, se distinguen por el nombre de su plantilla en `package.json`.
"""
import json
import sys
from collections.abc import Callable
from difflib import SequenceMatcher
from itertools import product
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from momentos import palabras_de, texto_guion  # noqa: E402

# Cuántos videos vecinos, los más nuevos, se miran.
VECINOS = 6
# Desde cuánto se parecen dos órdenes de tratamientos para decirlo, de 0 a 1.
PARECIDO = 0.85
# Con cuántas palabras seguidas, o tratamientos seguidos, dos videos abren igual.
ABRE_PALABRAS, ABRE_FORMAS = 4, 3


# ---------- Dentro del video ----------

def seguidos(lista: list[str | None], ques: list[str] | None = None) -> dict[int, str]:
    """Los momentos con el mismo tratamiento que el anterior, por su sitio en la lista. `None` es uno que no se pudo leer."""
    return {k: f"{ques[k] if ques else f'momento {k + 1}'}: `{t}` otra vez: dos momentos seguidos no llevan el mismo tratamiento"
            for k, t in enumerate(lista) if k and t and t == lista[k - 1]}


def pocos(lista: list[str | None], minimo: int, quien: str = "este video") -> list[str]:
    """Si hay menos tratamientos distintos de los que pide el estilo."""
    hay = sorted({t for t in lista if t})
    return [] if len(hay) >= minimo else [f"solo hay {len(hay)} tratamientos distintos ({', '.join(hay)}): {quien} lleva {minimo} o más"]


def tratamientos(lista: list[str | None], minimo: int, ques: list[str] | None = None, quien: str = "este video") -> list[str]:
    """Lo que falla de los tratamientos de un video, en orden: el mismo dos veces seguidas, o pocos distintos."""
    return [*seguidos(lista, ques).values(), *pocos(lista, minimo, quien)]


def aspecto_mal(aspecto, ejes: dict, quien: str = "este video") -> list[str]:
    """Lo que falla de un `aspecto` de varios ejes: hay que elegirlos todos, no hay uno por defecto."""
    if not isinstance(aspecto, dict):
        return [f"falta `aspecto`: {{{', '.join(json.dumps(e, ensure_ascii=False) for e in ejes)}}}, elegidos para {quien}"]
    malos = [f"aspecto: `{eje}` es {', '.join(hay)}" + (f", no «{aspecto[eje]}»" if aspecto.get(eje) else "")
             for eje, hay in ejes.items() if aspecto.get(eje) not in list(hay)]
    if sobran := set(aspecto) - set(ejes):
        malos.append(f"aspecto: clave(s) que no van: {', '.join(sorted(sobran))}")
    return malos


# ---------- Los videos de al lado ----------

def _estilo(proyecto: Path) -> str | None:
    """De qué estilo es un proyecto: el nombre de su plantilla. Una carpeta puede juntar videos de varios."""
    try:
        return json.loads((proyecto / "package.json").read_text(encoding="utf-8-sig")).get("name")
    except (OSError, ValueError, AttributeError):
        return None


def _leer(proyecto: Path, archivo: str, huella: Callable[[dict], dict], ejes: dict) -> dict | None:
    """Cómo es un video: su aspecto en los `ejes`, el orden de sus tratamientos y las palabras con que abre."""
    try:
        datos = json.loads((proyecto / archivo).read_text(encoding="utf-8-sig"))
        h = huella(datos)
        aspecto = h.get("aspecto")
        aspecto = aspecto if isinstance(aspecto, dict) else {next(iter(ejes), ""): aspecto}
        suyo = tuple(aspecto.get(e) for e in ejes)
        orden = [t for t in h.get("orden") or [] if t and isinstance(t, str)]
        fijo = datos.get("aspecto_fijo") is True
    except Exception:  # noqa: BLE001 — la `huella` es del estilo, y el vecino puede estar roto, a medias o ser de una versión vieja
        return None
    abre = h.get("abre")
    if abre is None:
        try:
            abre = texto_guion(proyecto)
        except (OSError, ValueError):
            abre = ""
    return {"nombre": proyecto.name, "aspecto": suyo if all(isinstance(v, str) for v in suyo) else None, "orden": orden,
            "fijo": fijo, "abre": palabras_de(str(abre))[:ABRE_PALABRAS]}


def vecinos(proyecto: Path, archivo: str, huella: Callable[[dict], dict], ejes: dict, cuantos: int = VECINOS) -> list[dict]:
    """Los últimos videos del mismo estilo en la carpeta donde está este, del más nuevo al más viejo. De los demás solo se mira la
    fecha: se abren de uno en uno, desde el más nuevo, hasta juntar `cuantos`."""
    proyecto = Path(proyecto).resolve()
    suyo, hay = _estilo(proyecto), []
    for f in proyecto.parent.glob(f"*/{archivo}"):
        try:
            if f.parent.resolve() != proyecto:
                hay.append((f.stat().st_mtime, f.parent))
        except OSError:
            continue
    fuera = []
    for _, otro in sorted(hay, reverse=True):
        if len(fuera) == cuantos:
            break
        if _estilo(otro) != suyo:
            continue
        if leido := _leer(otro, archivo, huella, ejes):
            fuera.append(leido)
    return fuera


def libres(ejes: dict, usados: list[tuple], cuantos: int = 3) -> list[tuple]:
    """Los aspectos que no están en `usados`, primero los que menos se les parecen y distintos entre sí."""
    quedan = [a for a in product(*ejes.values()) if a not in usados]
    fuera: list[tuple] = []
    while quedan and len(fuera) < cuantos:
        # Uno ya propuesto pesa como todos los vecinos juntos: tres con la misma letra no son tres ideas.
        peso = lambda a: sum((a[i] == u[i]) * n for i in range(len(a)) for u, n in [*((u, 1) for u in usados), *((u, len(usados) + 1) for u in fuera)])
        fuera.append(min(quedan, key=peso))
        quedan.remove(fuera[-1])
    return fuera


def avisos(proyecto: Path, archivo: str, huella: Callable[[dict], dict], ejes: dict, cuantos: int = VECINOS) -> list[str]:
    """
    En qué se parece este video a los últimos de su estilo en la misma carpeta: el aspecto (y cuáles están libres), el orden
    de los tratamientos y cómo abre. Nunca para.

    `archivo` es el de datos del estilo (`momentos.json`); `huella(datos)` devuelve de él `{"aspecto", "orden"}`: el aspecto
    como `{eje: opción}` (o la opción, con un solo eje) y la lista de tratamientos. Abre con las primeras palabras de
    `guion.md`, o con las de `"abre"` si la huella lo trae. `ejes`, los que hacen distinto un aspecto: `{eje: opciones}`.
    """
    yo = _leer(Path(proyecto).resolve(), archivo, huella, ejes)
    if not yo:
        return []
    otros = vecinos(proyecto, archivo, huella, ejes, cuantos)
    fuera = []
    if yo["aspecto"] and not yo["fijo"] and (otro := next((o for o in otros if o["aspecto"] == yo["aspecto"]), None)):
        usados = [o["aspecto"] for o in otros if o["aspecto"]]
        if hay := libres(ejes, usados):
            cuales = f" (libres: {', '.join(' con '.join(a) for a in hay)})"
        elif otros_aspectos := set(usados) - {yo["aspecto"]}:
            # Se usaron todos: el que hace más que no sale, y nunca el que ya lleva.
            cuales = f" (el que hace más que no sale: {' con '.join(max(otros_aspectos, key=usados.index))})"
        else:
            cuales = ""
        lleva = " con ".join(f"{e} {v}" if len(ejes) > 1 else v for e, v in zip(ejes, yo["aspecto"]))
        fuera.append(f"aspecto: «{otro['nombre']}» ya lleva {lleva}. Cámbialo{cuales}; si lo pidió el usuario o es una serie "
                     'que lo conserva, pon `"aspecto_fijo": true`')
    igual = lambda o: SequenceMatcher(None, yo["orden"], o["orden"], autojunk=False).ratio() >= PARECIDO
    if len(yo["orden"]) >= ABRE_FORMAS and (otro := next((o for o in otros if igual(o)), None)):
        fuera.append(f"orden: los tratamientos van casi en el mismo orden que en «{otro['nombre']}»: cambia alguno de sitio o usa otro")
    elif len(yo["orden"]) >= ABRE_FORMAS and (otro := next((o for o in otros if o["orden"][:ABRE_FORMAS] == yo["orden"][:ABRE_FORMAS]), None)):
        fuera.append(f"arranque: abre con lo mismo que «{otro['nombre']}» ({', '.join(yo['orden'][:ABRE_FORMAS])}): empieza por otra cosa")
    if len(yo["abre"]) == ABRE_PALABRAS and (otro := next((o for o in otros if o["abre"] == yo["abre"]), None)):
        fuera.append(f"arranque: el guion empieza con las mismas palabras que «{otro['nombre']}»: busca otro gancho")
    return fuera
