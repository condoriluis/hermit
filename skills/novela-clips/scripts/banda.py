"""banda.py — lo que suena debajo de las voces: la música según el tono de cada tramo, un ambiente continuo para que el corte de un
clip a otro no se oiga y un golpe donde la historia gira. Lo hace aquí mismo, sin muestras de nadie y sin servicios.

    python -I -B -X utf8 <skill>/scripts/banda.py --en <carpeta del proyecto> [--rehacer]

Lee `banda.json` y deja sus pistas en `recortes.json`, donde el Editor las cambia como cualquier audio. Va después del primer
montaje (usa lo que `unir.py` oyó en cada clip) y antes del último: con ellas puestas, se corre `unir.py` otra vez.

    { "musica": [{ "desde": "esc-01", "tono": "tension" }, { "desde": "esc-06", "tono": "pena" }], "golpes": ["esc-06"] }

`tono`: tension, pena, enredo, calma o ninguno (ese tramo va sin música). Un tramo con `"pista": "<archivo de la carpeta>"` usa
esa, que el usuario tiene que poder usar. `golpes`: las escenas que entran con uno. `"ambiente": false` lo quita.

La música la escribe `partitura.py` para el largo que tenga el video: crece con las escenas, se queda casi sola antes de cada golpe
y su último acorde cae con la última palabra. Cada historia tiene su tonalidad, su tempo y su motivo, que salen de su título; si no
gusta, `"semilla": 2` (o 3, 4…) da otra.

La música queda unos 16 dB bajo la voz y sube a 8 donde nadie suena: una reacción callada, una imagen quieta. Si el Editor
cambió estas pistas, para, salvo con `--rehacer`.
"""
import argparse
import re
import sys
import wave
import zlib
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
import comun  # noqa: E402
import larga  # noqa: E402
import unir  # noqa: E402
from disco import guardar_json  # noqa: E402
from hermit import ffmpeg  # noqa: E402
from musica import sonoridad  # noqa: E402

MARCA, SUYAS = "banda.json", "banda-"
# Cuánto queda cada cosa por debajo de la voz (LU) y cuánto cede la música mientras alguien suena.
MUSICA, AMBIENTE, GOLPE, CEDE = 8, 30, 6, 0.6
CRUCE = 0.8
TONOS = ("tension", "pena", "enredo", "calma")
# Lo que dura un golpe con su cola, y lo que se escribe de más: el largo se queda con la última cara (`larga.CIERRE`).
GOLPEA, COLA = 3.2, 2.0


def partitura():
    """`partitura.py`, que compone con NumPy; sin él, dice qué falta antes de tocar nada."""
    try:
        import partitura as p
    except ModuleNotFoundError as e:
        if e.name != "numpy":
            raise
        sys.exit("✗ Falta NumPy, con el que se compone la música: se instala en Hermit, en Opciones → Tu equipo, o con "
                 f"\"{sys.executable}\" -m pip install numpy. Sin él, el video se monta igual, sin música ni golpes")
    return p


def semilla_de(proyecto: Path, otra) -> int:
    """El número del que sale toda la música: el de la historia (su título, o la carpeta) y, si se pide `otra`, otra versión."""
    try:
        titulo = re.search(r"^# +(.+)", (proyecto / "guion.md").read_text(encoding="utf-8-sig"), re.M)
    except (OSError, UnicodeDecodeError):
        titulo = None
    de = titulo[1].strip() if titulo else f"{proyecto.parent.name}/{proyecto.name}"
    return zlib.crc32(f"{de}|{otra or 0}".encode())


def calla(parte: larga.Parte, linea: list[dict]) -> float | None:
    """El segundo del video en que acaba la última palabra."""
    acaba = None
    for b in linea:
        r = parte.clips.get(b["clip"]) or {}
        if r.get("silencio") or not b["normal"]:
            continue
        van = 0.0
        for a, z in b["segs"]:
            for s in parte.oir(b["clip"] if b["clip"] in parte.rutas else r["fuente"])[0]:
                if s["start"] < z and s["end"] > a:
                    acaba = max(acaba or 0.0, b["S"] + (van + min(s["end"], z) - a) / b["vel"])
            van += z - a
    return acaba


def escribir(x, salida: Path) -> None:
    with wave.open(str(salida), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(48000)
        w.writeframes((x.T * 32767).astype("<i2").tobytes())


def lufs(archivo: Path) -> float:
    v = sonoridad(archivo)[0]
    return v if v > unir.PISO_SILENCIO else sys.exit(f"✗ {archivo.name} no suena")


def leer(proyecto: Path, ids: list[str]) -> dict:
    """`banda.json`, comprobado contra las escenas que hay."""
    pide = comun.leer_json(proyecto / MARCA, None)
    if not isinstance(pide, dict):
        sys.exit(f"✗ No hay un {MARCA} que se pueda leer en {proyecto}: di en él el tono de cada tramo")
    malas, musica, golpes = [], pide.get("musica") or [], pide.get("golpes") or []
    if not isinstance(musica, list) or not all(isinstance(m, dict) for m in musica):
        sys.exit(f"✗ {MARCA}: `musica` es una lista de tramos con `desde` y `tono`")
    for m in musica:
        if m.get("desde") not in ids:
            malas.append(f"`desde` no es una escena del montaje: {m.get('desde')}")
        if m.get("pista"):
            pista = (proyecto / str(m["pista"])).resolve()
            if not pista.is_file() or not pista.is_relative_to(proyecto.resolve()):
                malas.append(f"no está {m['pista']} en la carpeta del proyecto")
        elif m.get("tono") not in (*TONOS, "ninguno"):
            malas.append(f"`tono` es {', '.join(TONOS)} o ninguno, no «{m.get('tono')}»")
    malas += [f"`golpes` nombra una escena que no está: {g}" for g in golpes if g not in ids]
    larga.para([f"{MARCA}: {m}" for m in malas])
    if len(golpes) > max(3, len(ids) // 5):
        print(f"· Aviso: {len(golpes)} golpes son muchos: deja solo donde la historia gira")
    if len(golpes) == len(ids) or len(musica) > max(3, len(ids) // 2):
        print("· Aviso: la música cambia casi en cada escena: un tono por acto se sigue mejor")
    return {"musica": sorted(musica, key=lambda m: ids.index(m["desde"])), "golpes": golpes, "ambiente": pide.get("ambiente") is not False,
            "semilla": pide.get("semilla")}


def poner(proyecto: Path, rehacer: bool) -> None:
    parte = larga.Parte(proyecto, transcribe=False)
    try:
        linea = larga.montaje({**parte.doc, "clips": parte.clips}, parte.rutas, parte.fin)
    except LookupError as e:
        sys.exit(f"✗ {e.args[0]} aún no se ha oído: monta el video una vez con unir.py y repite")
    if not linea:
        sys.exit(f"✗ {proyecto} no tiene clips en clips/esc-*.mp4")
    ids = larga.en_orden(linea)
    pide = leer(proyecto, ids)
    compone = partitura() if pide["golpes"] or any(not m.get("pista") and m.get("tono") != "ninguno" for m in pide["musica"]) else None
    antes = parte.lista("audios")
    suyas = [a for a in antes if str(a.get("id", "")).startswith(SUYAS)]
    otras = [a for a in antes if a not in suyas]
    if not rehacer and suyas != comun.leer_json(proyecto / "revision" / MARCA, []):
        sys.exit("✗ El Editor cambió la música o los golpes: ponerlos otra vez borraría eso. Si el usuario lo quiere así, repite con --rehacer")
    if ajenas := [a.get("nombre") or a.get("id") for a in otras if not a.get("origenClip")]:
        sys.exit(f"✗ El montaje ya lleva su sonido ({', '.join(map(str, ajenas[:3]))}): quítalo en el Editor si quieres este")
    voz = larga.volumen_de(parte, linea, parte.clips)
    if voz is None:
        sys.exit("✗ Nadie suena en el montaje: no hay voz bajo la que poner la música")
    entra = {c: min(b["S"] for b in linea if b["clip"] == c) for c in ids}
    total, carpeta, semilla = larga.final(linea), proyecto / "audio", semilla_de(proyecto, pide["semilla"])
    # El acorde del final, con la última palabra; si detrás no queda nada, un poco antes para que se oiga.
    acorde = max(0.0, min(calla(parte, linea) or total, total - 0.6))
    golpes = [entra[g] for g in pide["golpes"]]
    carpeta.mkdir(exist_ok=True)
    nuevas = []

    def pista(nombre: str, titulo: str, en: float, dura: float, bajo: float, **mas) -> None:
        archivo = carpeta / f"{SUYAS}{nombre}.wav"
        vol = max(0.01, round(min(2.0, 10 ** ((voz - bajo - lufs(archivo)) / 20)), 2))
        nuevas.append({"id": f"{SUYAS}{nombre}", "nombre": titulo, "src": f"audio/{archivo.name}", "inicio": 0,
                       "fin": round(min(dura, total - larga.JUSTO - en), 2),
                       "en": round(en, 2), "volumen": vol, "silencio": False, "fadeIn": 0, "fadeOut": 0, **mas})

    def sale(nombre: str) -> str:
        return str(carpeta / f"{SUYAS}{nombre}.wav")

    comunes = ["-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le"]
    for n, m in enumerate(pide["musica"], 1):
        sigue = pide["musica"][n] if n < len(pide["musica"]) else None
        acaba = entra[sigue["desde"]] if sigue else total
        if m.get("tono") == "ninguno" and not m.get("pista"):
            continue
        # Cierra con su acorde si detrás no viene más música.
        en, cierra = entra[m["desde"]], not sigue or (sigue.get("tono") == "ninguno" and not sigue.get("pista"))
        dura = min(total, acaba + (0 if cierra else CRUCE)) - en
        escrita = dura + (COLA if cierra else 0)
        if m.get("pista"):
            ffmpeg("-stream_loop", "-1", "-i", str((proyecto / m["pista"]).resolve()), "-map", "0:a:0", "-t", f"{escrita:.3f}", *comunes, sale(f"musica-{n}"))
        else:
            notas = compone.componer(m["tono"], escrita, semilla, [g - en for g in golpes if en < g <= acaba], [s - en for s in entra.values() if en <= s < acaba],
                                     max(0.0, (acaba - 0.6 if sigue else acorde) - en) if cierra else acaba - en, cierra, n - 1)
            escribir(compone.tocar(notas, escrita, m["tono"], semilla), Path(sale(f"musica-{n}")))
        pista(f"musica-{n}", f"Música: {m.get('tono') or 'pista'}", en, dura, MUSICA, ducking=CEDE,
              fadeIn=0.2, fadeOut=min(0.4, dura / 3) if cierra else CRUCE)
    if pide["ambiente"]:
        ffmpeg("-f", "lavfi", "-i", f"anoisesrc=color=brown:seed=7:amplitude=0.3:sample_rate=48000:duration={total + COLA:.3f}",
               "-af", "highpass=f=70,lowpass=f=700", *comunes, sale("ambiente"))
        pista("ambiente", "Ambiente", 0, total, AMBIENTE, fadeIn=0.2, fadeOut=0.6)
    for n, en in enumerate(golpes, 1):
        escribir(compone.golpe((n - 1) % 3, semilla), Path(sale(f"golpe-{n}")))
        pista(f"golpe-{n}", "Golpe", en, min(GOLPEA, total - en), GOLPE, fadeOut=0.4)
    hechos = {Path(a["src"]).name for a in nuevas}
    for f in carpeta.glob(f"{SUYAS}*.wav"):
        if f.name not in hechos:
            f.unlink()
    guardar_json(proyecto / "recortes.json", {**parte.doc, "version": 2, "clips": parte.clips, "audios": [*otras, *nuevas]})
    guardar_json(proyecto / "revision" / MARCA, nuevas)
    print(f"✓ {len(nuevas)} pistas bajo la voz ({voz:.1f} LUFS):")
    for a in nuevas:
        print(f"  {a['en']:.1f} s  {a['nombre']} ({a['fin']:.1f} s, volumen {a['volumen']:g})")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--en", type=Path, default=Path.cwd(), help="la carpeta del proyecto")
    p.add_argument("--rehacer", action="store_true")
    a = p.parse_args()
    poner(a.en.resolve(), a.rehacer)
    print("Ahora vuelve a montar con unir.py")


if __name__ == "__main__":
    main()
