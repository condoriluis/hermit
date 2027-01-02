"""segun_guion.py — lo que dijo la voz, escrito como en el guion: para encontrar cada momento y para los subtítulos. Sin NumPy.

    segmentos = corregir(segmentos, {"alvor": "Albor"}, texto_guion(PROYECTO), "es-419")
"""
import difflib
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from momentos import palabras_tiempo  # noqa: E402
from numeros import con_punto, unidades  # noqa: E402


def corregir(segmentos: list[dict], corrige: dict | None, guion: str = "", idioma: str = "es-419") -> list[dict]:
    """Lo que la transcripción oyó mal (un apellido, una marca), como se escribe: lo leen los subtítulos. Con el `guion` (lo
    que se dice), lo que la voz dijo igual queda escrito como en él (`segun_guion`)."""
    fuera = []
    for s in segmentos:
        texto = s.get("text", "")
        for oido, escrito in (corrige or {}).items():
            texto = re.sub(rf"(?<!\w){re.escape(oido)}(?!\w)", lambda _, e=escrito: e, texto, flags=re.I)
        fuera.append({**s, "text": texto})
    return segun_guion(fuera, guion, idioma) if guion else fuera


def segun_guion(segmentos: list[dict], guion: str, idioma: str = "es-419") -> list[dict]:
    """Los segmentos con las palabras y los signos del guion donde la voz dijo lo mismo, también si uno lo escribe con cifras y
    el otro con letras («74» y «setenta y cuatro»): así cada momento encuentra su palabra y los subtítulos se leen como se
    escribieron. Donde la voz dijo otra cosa, queda la voz. Los decimales van con punto, como en el resto de la pantalla."""
    escritas = re.sub(r"[*_`]+", "", guion).split()
    dichas = [(k, *p) for k, s in enumerate(segmentos) for p in _con_tiempo(s)]
    oidas = [w for *_, w in dichas]
    cuanto = lambda us: {q[1] for *_, q in us if isinstance(q, tuple)}
    del_guion = unidades(escritas, idioma)
    de_la_voz = unidades(oidas, idioma, cuanto(del_guion))
    del_guion = [u for u in unidades(escritas, idioma, cuanto(de_la_voz)) if u[2]]
    textos = [con_punto(" ".join(oidas[a:b]), idioma) for a, b, _ in de_la_voz]
    igual = [False] * len(de_la_voz)
    for a, b, n in difflib.SequenceMatcher(None, [q for *_, q in del_guion], [q for *_, q in de_la_voz], autojunk=False).get_matching_blocks():
        for k in range(n):
            desde, hasta, _ = del_guion[a + k]
            textos[b + k], igual[b + k] = con_punto(" ".join(escritas[desde:hasta]), idioma), True
        # Lo que la voz ya no dijo se llevó el punto de la frase: se queda el suyo.
        if n and a + n < len(del_guion) and (cierra := re.search(r"[.?!…]+$", oidas[de_la_voz[b + n - 1][1] - 1])) and not re.search(r"[.?!…:;]$", textos[b + n - 1]):
            textos[b + n - 1] = textos[b + n - 1].rstrip(",") + cierra[0]
    # Cada unidad, en el segmento donde empieza. Una cifra que cambió de largo va en el suyo: dentro de un segmento el tiempo
    # se reparte por letras, y correría a las demás. Si su tiempo ya salía de ahí, lo que se dice con más letras lo acerca.
    largo = lambda t: len(re.sub(r"\W", "", t))
    fuera: list[dict] = []
    for (a, b, que), texto, suya in zip(de_la_voz, textos, igual):
        k, t0, t1 = dichas[a][0], dichas[a][1], dichas[b - 1][2]
        antes, ahora = largo(" ".join(oidas[a:b])), largo(texto)
        sola = suya and isinstance(que, tuple) and (ahora != antes if segmentos[k].get("words") else ahora < antes)
        if not sola and fuera and fuera[-1]["_k"] == k and not fuera[-1]["_sola"]:
            fuera[-1].update(end=t1, text=f"{fuera[-1]['text']} {texto}")
        else:
            fuera.append({"start": t0, "end": t1, "text": texto, "_k": k, "_sola": sola})
    enteros = [s["_k"] for s in fuera]
    return [{**segmentos[s["_k"]], "text": s["text"]} if enteros.count(s["_k"]) == 1 and s["end"] <= segmentos[s["_k"]]["end"]
            else {"start": s["start"], "end": s["end"], "text": s["text"]} for s in fuera]


def _con_tiempo(s: dict) -> list[tuple[float, float, str]]:
    """Las palabras de un segmento con su tiempo: el que midió la transcripción o, sin él, repartido como en los subtítulos."""
    palabras, suyas = str(s.get("text", "")).split(), s.get("words") or []
    if palabras and len(palabras) == len(suyas) and all("start" in w and "end" in w for w in suyas):
        dichas = [(w["start"], w["end"], p) for w, p in zip(suyas, palabras)]
    else:
        dichas = palabras_tiempo([s], 0.0)
    if dichas:
        # Las cuentas no mueven por un pelo dónde empieza y acaba el segmento.
        dichas[0] = (s["start"], *dichas[0][1:])
        dichas[-1] = (dichas[-1][0], s["end"], dichas[-1][2])
    return dichas
