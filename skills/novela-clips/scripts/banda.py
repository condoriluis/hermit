"""banda.py — lo que suena debajo de las voces: la música según el tono de cada tramo, un ambiente continuo para que el corte de un
clip a otro no se oiga y un golpe donde la historia gira. Lo hace aquí mismo, sin muestras de nadie y sin servicios.

    python -I -B -X utf8 <skill>/scripts/banda.py --en <carpeta del proyecto> [--rehacer]

Lee `banda.json` y deja sus pistas en `recortes.json`, donde el Editor las cambia como cualquier audio. Va después del primer
montaje (usa lo que `unir.py` oyó en cada clip) y antes del último: con ellas puestas, se corre `unir.py` otra vez.

    { "musica": [{ "desde": "esc-01", "tono": "tension" }, { "desde": "esc-06", "tono": "pena" }], "golpes": ["esc-06"] }

`tono`: tension, pena, enredo, calma o ninguno (ese tramo va sin música). Un tramo con `"pista": "<archivo de la carpeta>"` usa
esa, que el usuario tiene que poder usar. `golpes`: las escenas que entran con uno. `"ambiente": false` lo quita.

La música queda unos 16 dB bajo la voz y sube a 8 donde nadie suena: una reacción callada, una imagen quieta. Si el Editor
cambió estas pistas, para, salvo con `--rehacer`.
"""
import argparse
import array
import math
import re
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
import comun  # noqa: E402
import larga  # noqa: E402
import unir  # noqa: E402
from disco import guardar_json  # noqa: E402

SR = 24000
MARCA, SUYAS = "banda.json", "banda-"
# Cuánto queda cada cosa por debajo de la voz (LU) y cuánto cede la música mientras alguien suena.
MUSICA, AMBIENTE, GOLPE, CEDE = 8, 30, 6, 0.6
CRUCE = 0.8
# Cada tono: las notas (MIDI) de sus cuatro compases, cada cuánto entra una, cuánto se queda sonando, su timbre y su fondo.
TONOS = {
    "tension": {"notas": [(38, 50, 53), (38, 50, 53), (37, 49, 53), (37, 49, 52)], "paso": 1.0, "cola": 0.5, "pulso": True, "fondo": 0.5, "brillo": 900},
    "pena": {"notas": [(57, 60, 64, 69), (53, 57, 60, 65), (48, 55, 60, 64), (52, 56, 59, 64)], "paso": 1.0, "cola": 2.6, "pulso": False, "fondo": 0.25, "brillo": 2200},
    "enredo": {"notas": [(48, 55, 60, 55), (50, 57, 62, 57), (43, 55, 59, 55), (48, 55, 64, 60)], "paso": 0.5, "cola": 0.16, "pulso": False, "fondo": 0.0, "brillo": 3200},
    "calma": {"notas": [(48, 55, 64), (45, 52, 60), (53, 57, 60), (43, 50, 59)], "paso": 2.0, "cola": 3.0, "pulso": False, "fondo": 0.4, "brillo": 1600},
}


def ffmpeg(*args: str) -> str:
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-y", *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode:
        sys.exit(f"✗ FFmpeg no pudo con el sonido:\n{r.stderr[-600:]}")
    return r.stderr


def nota(pista: array.array, midi: float, en: float, cola: float, fuerza: float, entra: float = 0.006) -> None:
    """Una nota que se apaga, con tres armónicos. Lo que pasa del final sigue al principio: la vuelta no se nota."""
    f, n, largo = 440 * 2 ** ((midi - 69) / 12), len(pista), int(min(cola * 5, 6) * SR)
    ini = int(en * SR)
    for k in range(largo):
        t = k / SR
        x = 2 * math.pi * f * t
        suelta = min(1.0, (largo - k) / (0.05 * SR))
        pista[(ini + k) % n] += fuerza * min(1.0, t / entra) * suelta * math.exp(-t / cola) * (
            math.sin(x) + 0.35 * math.sin(2 * x) * math.exp(-t / cola) + 0.12 * math.sin(3 * x))


def vuelta(tono: str) -> array.array:
    """Los cuatro compases de un tono, que se repiten sin corte."""
    como = TONOS[tono]
    compas = como["paso"] * 4
    pista = array.array("f", bytes(4 * int(compas * 4 * SR)))
    for c, notas in enumerate(como["notas"]):
        for k in range(4):
            nota(pista, notas[k % len(notas)] + 12, c * compas + k * como["paso"], como["cola"], 0.22)
        if como["fondo"]:
            for m in notas[:3]:
                nota(pista, m, c * compas, compas * 0.7, como["fondo"] * 0.2, entra=compas * 0.3)
        if como["pulso"]:
            for k in range(4):
                for corre, fuerza in ((0, 0.5), (0.24, 0.3)):
                    nota(pista, 31, c * compas + k * como["paso"] + corre, 0.09, fuerza)
    return pista


def golpe(tipo: int) -> array.array:
    """Tres distintos, para que no suene siempre el mismo: uno grave, unas cuerdas que chocan y dos latidos."""
    pista = array.array("f", bytes(4 * int(2.4 * SR)))
    if tipo == 0:
        for m, fuerza in ((38, 0.8), (50, 0.5), (57, 0.25)):
            nota(pista, m, 0, 0.4, fuerza)
    elif tipo == 1:
        for m in (50, 56, 57, 62):
            nota(pista, m, 0, 0.35, 0.25, entra=0.03)
    else:
        for en, fuerza in ((0, 0.8), (0.3, 0.5)):
            nota(pista, 43, en, 0.12, fuerza)
    return pista


def escribir(pista: array.array, salida: Path) -> None:
    tope = max(max(pista), -min(pista), 1e-6)
    datos = array.array("h", (int(x / tope * 26000) for x in pista))
    if sys.byteorder == "big":
        datos.byteswap()
    with wave.open(str(salida), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(datos.tobytes())


def sonoridad(archivo: Path) -> float:
    medidas = re.findall(r"\bI:\s+(-?[\d.]+) LUFS", ffmpeg("-i", str(archivo), "-map", "0:a:0", "-af", "ebur128", "-f", "null", "-"))
    v = float(medidas[-1]) if medidas else -70.0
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
    if len(golpes) > 3:
        print(f"· Aviso: {len(golpes)} golpes son muchos: deja los dos o tres donde la historia gira")
    if len(golpes) == len(ids) or len(musica) > max(3, len(ids) // 2):
        print("· Aviso: la música cambia casi en cada escena: un tono por acto se sigue mejor")
    return {"musica": sorted(musica, key=lambda m: ids.index(m["desde"])), "golpes": golpes, "ambiente": pide.get("ambiente") is not False}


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
    total, carpeta = larga.final(linea), proyecto / "audio"
    carpeta.mkdir(exist_ok=True)
    nuevas = []

    def pista(nombre: str, titulo: str, en: float, dura: float, bajo: float, **mas) -> None:
        archivo = carpeta / f"{SUYAS}{nombre}.wav"
        vol = max(0.01, round(min(2.0, 10 ** ((voz - bajo - sonoridad(archivo)) / 20)), 2))
        nuevas.append({"id": f"{SUYAS}{nombre}", "nombre": titulo, "src": f"audio/{archivo.name}", "inicio": 0, "fin": round(dura, 2),
                       "en": round(en, 2), "volumen": vol, "silencio": False, "fadeIn": 0, "fadeOut": 0, **mas})

    def sale(nombre: str) -> str:
        return str(carpeta / f"{SUYAS}{nombre}.wav")

    comunes = ["-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le"]
    with tempfile.TemporaryDirectory() as tmp:
        for n, m in enumerate(pide["musica"], 1):
            acaba = entra[pide["musica"][n]["desde"]] if n < len(pide["musica"]) else total
            if m.get("tono") == "ninguno" and not m.get("pista"):
                continue
            en = entra[m["desde"]]
            dura = min(total, acaba + (CRUCE if acaba < total else 0)) - en
            if m.get("pista"):
                de, brillo = (proyecto / m["pista"]).resolve(), "anull"
            else:
                de = Path(tmp) / f"{m['tono']}.wav"
                if not de.exists():
                    escribir(vuelta(m["tono"]), de)
                brillo = f"lowpass=f={TONOS[m['tono']]['brillo']},aecho=0.8:0.6:60|130|210:0.3|0.22|0.14"
            ffmpeg("-v", "info", "-stream_loop", "-1", "-i", str(de), "-map", "0:a:0", "-af", brillo, "-t", f"{dura:.3f}", *comunes, sale(f"musica-{n}"))
            pista(f"musica-{n}", f"Música: {m.get('tono') or 'pista'}", en, dura, MUSICA, ducking=CEDE,
                  fadeIn=CRUCE if n > 1 else 0.2, fadeOut=CRUCE if acaba < total else min(1.5, dura / 3))
        if pide["ambiente"]:
            ffmpeg("-f", "lavfi", "-i", f"anoisesrc=color=brown:seed=7:amplitude=0.3:sample_rate=48000:duration={total:.3f}",
                   "-af", "highpass=f=70,lowpass=f=700", *comunes, sale("ambiente"))
            pista("ambiente", "Ambiente", 0, total, AMBIENTE, fadeIn=0.2, fadeOut=0.6)
        for n, g in enumerate(pide["golpes"], 1):
            de = Path(tmp) / f"golpe-{(n - 1) % 3}.wav"
            if not de.exists():
                escribir(golpe((n - 1) % 3), de)
            ffmpeg("-i", str(de), "-af", "aecho=0.8:0.6:70|150:0.3|0.18", *comunes, sale(f"golpe-{n}"))
            pista(f"golpe-{n}", "Golpe", entra[g], min(2.4, total - entra[g]), GOLPE, fadeOut=0.4)
    hechos = {Path(a["src"]).name for a in nuevas}
    for f in carpeta.glob(f"{SUYAS}*.wav"):
        if f.name not in hechos:
            f.unlink()
    guardar_json(proyecto / "recortes.json", {**parte.doc, "version": 2, "clips": parte.clips, "audios": [*otras, *nuevas]})
    guardar_json(proyecto / "revision" / MARCA, nuevas)
    print(f"✓ {len(nuevas)} pistas bajo la voz ({voz:.1f} LUFS):")
    for a in nuevas:
        print(f"  {a['en']:.1f} s  {a['nombre']} ({a['fin']:.1f} s, volumen {a['volumen']:g})")
    print("Ahora vuelve a montar con unir.py")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--en", type=Path, default=Path.cwd(), help="la carpeta del proyecto")
    p.add_argument("--rehacer", action="store_true")
    a = p.parse_args()
    poner(a.en.resolve(), a.rehacer)


if __name__ == "__main__":
    main()
