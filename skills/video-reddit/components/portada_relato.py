"""portada_relato.py — la portada de una historia con su mundo: su imagen más fuerte, compuesta otra vez para verse pequeña.

El título va arriba (a la izquierda en horizontal) y quien importa, debajo (a la derecha), en el lugar donde pasa.
`pagina` devuelve el HTML; `scripts/pagina.mjs` lo hace imagen.
"""
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI))
import cosas  # noqa: E402
import escenas as antes  # noqa: E402
import gente  # noqa: E402
import relato  # noqa: E402
import sitios  # noqa: E402
from comp import esc  # noqa: E402
from portada import MEDIDAS, RELLENO, TITULO, renglones  # noqa: E402
from trazos import svg  # noqa: E402


def _lejos_de(plan, k: int, cosa: str) -> float:
    """A cuánto queda quien sale en una escena de la mesa donde está `cosa`; sin ella, muy lejos."""
    t = plan.de[k]
    hay, mesa = t.presentes[t.escenas.index(k)], sitios.mesa_de(t.en)
    if cosa not in (plan.escenas[k].get("sobre") or ()) or mesa is None:
        return 1e9
    return round(abs(relato.sitio_de(t.en, hay[0], hay)[0] - mesa) / 100)


def elegir(plan) -> int:
    """La escena de la portada: quien la vive, y con él el objeto que lo mueve todo. La que abre, si hay alguien; si no, la del giro."""
    todas = plan.escenas
    giro = next((k for k, e in enumerate(todas) if e["trato"] == "giro"), 0)
    con_gente = [k for k in (0, giro, *range(len(todas))) if plan.de[k].tipo in ("sitio", "recuerdo") and plan.de[k].presentes[plan.de[k].escenas.index(k)]]
    if abre := todas[0].get("dibujo"):
        # Si la historia abre con un objeto, la portada lo enseña también: quien lo vive, con eso delante.
        con_gente.sort(key=lambda k: _lejos_de(plan, k, abre))
    return con_gente[0] if con_gente else 0


def pagina(plan, letras: Path) -> str:
    datos, formato = plan.datos, "vertical" if plan.v else "horizontal"
    w, h = MEDIDAS[formato]
    x, y, an, al = TITULO[formato]
    tono, k = datos["tono"], elegir(plan)
    t = plan.de[k]
    s = sitios.sitio(t.en, "po", tono, t.luz, plan.semilla, vista=relato.vista_de(datos, t.en))
    hay = t.presentes[t.escenas.index(k)] if t.tipo in ("sitio", "recuerdo") else []
    # Quien importa, grande y en su lado; el lugar, detrás.
    q = next((p for p in hay if p["es"] == plan.escenas[k].get("mira")), hay[0]) if hay else None
    foco = (470, 1230) if plan.v else (900, 330)
    if q:
        px, py, mira, _ = relato.sitio_de(t.en, q, hay)
        mira = relato.mirada(q, mira)
        quien = datos["mundo"]["personajes"][q["es"]]
        alto = 400 * gente.TALLAS[quien.get("talla") or "adulto"]
        cx, cy, z = px + 30 * mira, py - alto + gente.POSES.get(q["hace"], gente.REPOSO)["y"], (2.05 if plan.v else 1.18) * (1 if alto > 300 else 1.3)
    else:
        (cx, cy), z = sitios.puntos(t.en)[0]["centro"], 1.5 if plan.v else .85
    capas, estilos = [], []

    def persona(p, j):
        px, py, mira, _ = relato.sitio_de(t.en, p, hay)
        mira = relato.mirada(p, mira)
        quien = datos["mundo"]["personajes"][p["es"]]
        if p["hace"] == gente.ESPALDAS:
            d = gente.espalda(f"pg{j}", quien, s.p)
        else:
            d = gente.rig(f"pg{j}", quien, s.p, cosas.en_mano(p["lleva"], s.p) if p.get("lleva") else "")
            estilos.extend(f"#{id}{{transform:{giro};transform-origin:0 0}}" for id, giro in gente.quieto(f"pg{j}", relato.Relato.pose(p["hace"], quien, p.get("lleva"))))
        return f'<g transform="translate({px} {py}) scale({mira} 1)">{d}</g>'

    gente_ = "".join(persona(p, j) for j, p in enumerate(hay))
    if (mesa := next((e["sobre"] for e in reversed(plan.escenas[:k + 1]) if e.get("sobre") is not None and plan.de[plan.escenas.index(e)] is t), None)):
        gente_mesa = relato.quieto_en_la_mesa(s, mesa)
    else:
        gente_mesa = ""
    puesta = False
    for nombre, prof, d in s.planos:
        if not puesta and nombre in ("delante", "cerca"):
            capas.append(f"{gente_}{d if nombre == 'delante' else ''}{gente_mesa}")
            puesta = True
            if nombre == "delante":
                continue
        if nombre != "cerca":  # lo que va en primer plano taparía el título
            capas.append(d)
    if not puesta:
        capas.append(gente_ + gente_mesa)
    dentro = svg("".join(capas), sitios.W, sitios.H, s.defs)
    lineas, letra = renglones(str(datos["portada_titulo"]).strip(), tono, formato)
    bloques = "".join(f'<div><span{" class=fuerte" if i == len(lineas) - 1 else ""}>{esc(linea)}</span></div>' for i, linea in enumerate(lineas))
    css = relato.css_del_tono(tono) + "".join((AQUI.parent / "assets" / f).read_text(encoding="utf-8") for f in ("escenas.css", "mundo.css"))
    css = css.replace('url("fonts/', f'url("{letras.resolve().as_uri()}/')
    base = "linear-gradient(180deg,color-mix(in srgb,var(--nr-sombra) 55%,transparent) 0,color-mix(in srgb,var(--nr-sombra) 26%,transparent) 34%,transparent 52%)" if plan.v \
        else "linear-gradient(90deg,color-mix(in srgb,var(--nr-sombra) 58%,transparent) 0,color-mix(in srgb,var(--nr-sombra) 26%,transparent) 38%,transparent 60%)"
    llena = ("document.fonts.ready.then(()=>{const t=document.querySelector('.hn-titular'),b=[...t.children],an=Math.max(...b.map(x=>x.offsetWidth)),"
             f"al=b.reduce((s,x)=>s+x.offsetHeight,0);t.style.fontSize=Math.floor({letra}*Math.min({an}/an,{al}/al,1.3))+'px'}})")
    return (f'<!doctype html><meta charset="utf-8"><style>*{{margin:0;box-sizing:border-box}}body{{width:{w}px;height:{h}px;overflow:hidden;position:relative}}\n{css}\n{"".join(estilos)}</style>'
            f'<body><div class="nr-mundo"><div class="nr-plano" style="transform:translate({foco[0] - cx * z:.1f}px,{foco[1] - cy * z:.1f}px) scale({z})">{dentro}</div></div>'
            f'<div style="position:absolute;inset:0;background:{base}"></div><div class="nr-ambiente" style="opacity:.25"></div>'
            f'<div class="hn-titular t-{tono}" style="left:{x}px;top:{y}px;height:{al}px;font-size:{letra}px;--hn-lado:{RELLENO}em">{bloques}</div><script>{llena}</script></body>')

