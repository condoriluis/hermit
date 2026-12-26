"""reparto.py — qué fotos y qué palabras lleva cada plano de un `publicidad.json`: lo mismo para comprobarlo y para montarlo. Sin
NumPy: `--revisa` tiene que poder decir lo que falta en cualquier compu.
"""


def fotos_de(datos: dict, p: dict) -> list[tuple[str, dict]]:
    """Lo que enseña un plano: (su papel, `{"foto"|"clip": …}`), en orden."""
    ve, suyo = p["ve"], (datos.get("producto") or {}).get("foto")
    una = lambda papel, ref: [(papel, {"foto": ref})] if ref else []
    if ve == "antes_despues":
        return una("antes", p.get("foto_antes")) + una("despues", p.get("foto_despues"))
    if ve == "pantalla":
        return [x for s in p.get("pantallas") or [] for x in una("pantallas", s.get("foto"))]
    if ve == "escena":
        return [("escena", {"clip": p["clip"], **{k: p[k] for k in ("desde", "velocidad") if k in p}})] if p.get("clip") else una("escena", p.get("foto"))
    if ve == "testimonio":
        return una("persona", p.get("foto")) or una("producto", suyo)
    if ve == "detalle":
        return una("detalle", p.get("foto") or suyo)
    if p.get("pantalla"):
        return una("pantalla", p["pantalla"])
    return una("producto", p.get("foto") or suyo) + una("cae", p.get("cae") if ve == "producto" else None) + [x for o in (p.get("otros") or [])[:2] for x in una("otros", o)]


def puntos(planos: list[dict]) -> list[dict]:
    """Todo lo que espera a la voz, en el orden en que se dice: cada plano y, dentro, lo que entra con su propia palabra."""
    fuera = []
    for k, p in enumerate(planos):
        cosas = [(None, p)]
        if p.get("entra") is not None:
            cosas.append(("entra", {"palabra": p["entra"]} if isinstance(p["entra"], str) else {"t": p["entra"]}))
        cosas += [((clave, j), x) for clave in ("lista", "pantallas") for j, x in enumerate(p.get(clave) or []) if x.get("palabra") or x.get("t") is not None]
        for de, x in cosas:
            fuera.append({**{c: x[c] for c in ("palabra", "vez", "t") if x.get(c) is not None}, "de": (k, de)})
    return fuera
