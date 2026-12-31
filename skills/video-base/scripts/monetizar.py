"""
Para monetizar: ¿el video terminado dura de verdad de 65 a 90 s? Lo pide la línea `Duración: 65 a 90 s` (DURACION.md).

    python -I -B -X utf8 <base>/scripts/monetizar.py <video.mp4 | voz.wav>

Mide el archivo, no el guion, con las dos puntas incluidas. Si se queda corto o se pasa, dice cuánto dura, cuánto falta o
sobra y qué cambiar, y sale con 1: así no se entrega. Se corre al final, sobre el MP4 de `out/` ya con su portada (que
suma un cuadro); sobre la voz sirve para enterarse antes de renderizar.

Los números de la opción viven aquí: DURACION.md y las guías de los estilos los repiten, y `server/monetizar.test.ts`
falla si no coinciden. Los estilos de clips de Flow no lo usan: su duración sale de cuántos clips se piden.

Un `hacer.py` lo comprueba con la misma llamada en dos sitios. Solo hace algo si su archivo de datos trae
`"monetizar": true`:

    monetizar.comprobar(PROYECTO, datos, vertical)               con lo de --revisa: el guion o, si ya está, la voz
    monetizar.comprobar(PROYECTO, datos, vertical, video=final)  lo último, con la portada ya puesta

Por debajo están `antes` y `al_final`, para quien ya tiene la voz y las palabras a mano.
"""

import subprocess
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos

SEGUNDOS = (65, 90)
# Una guía para escribir el guion: caben en ese tramo tanto si la voz lee a 2,6 por segundo como a 3. Decide la voz medida.
PALABRAS = (200, 230)
POR_SEGUNDO = 2.8  # la mitad de esas dos: para decir en palabras los segundos que faltan o sobran
CUADRO = 1 / 30  # lo que suma la portada de un vertical


def medir(archivo) -> float:
    """
    Los segundos de un video o un audio. En un video cuentan sus cuadros, del primero al último: la duración que dice el
    archivo no vale, porque el AAC rellena su último bloque y, con la portada pegada, la imagen dice dos cuadros menos de
    los que tiene. Si el sonido sigue de verdad tras la imagen, cuenta el sonido.
    """
    def ffprobe(*args) -> str:
        return subprocess.run(["ffprobe", "-v", "error", *args, "-of", "csv=p=0", str(archivo)],
                              capture_output=True, text=True, encoding="utf-8").stdout

    try:
        total = float(ffprobe("-show_entries", "format=duration"))
    except ValueError:
        sys.exit(f"✗ No pude medir {archivo}: no es un video ni un audio que FFprobe sepa leer")
    cuadros = []
    for linea in ffprobe("-select_streams", "v:0", "-show_entries", "packet=pts_time,duration_time").splitlines():
        try:
            pts, dura = (float(x) for x in linea.split(",")[:2])
        except ValueError:
            continue  # un paquete sin tiempo
        cuadros.append((pts, pts + dura))
    if not cuadros:
        return total
    imagen = max(fin for _, fin in cuadros) - min(pts for pts, _ in cuadros)
    return total if total - imagen > 0.1 else imagen


def falla(segundos: float, que: str = "El video") -> str:
    """Por qué esa duración no vale para monetizar y qué cambiar, o "" si vale."""
    s = round(segundos, 2)
    menos, mas = SEGUNDOS
    if menos <= s <= mas:
        return ""
    corto = s < menos
    faltan = menos - s if corto else s - mas
    return (f"{que} dura {s:.2f} s y para monetizar va de {menos} a {mas} s: {'faltan' if corto else 'sobran'} "
            f"{faltan:.2f} s (unas {max(1, round(faltan * POR_SEGUNDO))} palabras). "
            + ("Añade historia al guion (un hecho, una consecuencia, una prueba) y rehaz la voz y el video. No lo alargues "
               "con voz más lenta, escenas repetidas, silencio ni relleno."
               if corto else
               "Quita del guion lo que menos aporta y rehaz la voz y el video. No aceleres la voz ni cortes el final."))


def antes(palabras: int, voz: Path | None, portada: bool, respiro: float = 0) -> None:
    """
    Antes de renderizar. Sin voz todavía, avisa si el guion se aleja de la guía, sin parar: cada voz lee a su ritmo. Con
    ella, para si lo que mide, más el `respiro` que el video sigue tras ella y el cuadro de la portada, no vale.
    """
    if voz:
        if mal := falla(medir(voz) + respiro + (CUADRO if portada else 0), "Con esta voz, el video"):
            sys.exit(f"✗ {mal}")
        return
    menos, mas = PALABRAS
    if not menos <= palabras <= mas:
        print(f"· Aviso: el guion narra {palabras} palabras; para durar de {SEGUNDOS[0]} a {SEGUNDOS[1]} s suelen hacer falta "
              f"de {menos} a {mas}. " + ("Añade historia, no relleno." if palabras < menos else "Quita lo que menos aporta.")
              + " Decide lo que mida la voz.")


def al_final(video) -> None:
    """El MP4 terminado, con su portada: si no vale, para y dice qué cambiar."""
    if mal := falla(medir(video)):
        sys.exit(f"✗ {mal}")


def mal_escrito(datos: dict) -> list[str]:
    """Lo que falla de cómo está escrito `monetizar`, para decirlo con los demás errores del archivo."""
    return [] if isinstance(datos.get("monetizar", False), bool) else ["`monetizar` es true (el video dura de 65 a 90 s) o se quita"]


def comprobar(proyecto: Path, datos: dict, vertical: bool, video: Path | None = None, voz: Path | None = None,
              palabras: int | None = None, respiro: float = 0) -> None:
    """
    Todo lo de «Para monetizar» en una llamada; sin `"monetizar": true` en `datos`, nada. Con `video`, mide el terminado y
    para si no vale. Sin él, lo de `antes`, con la voz más nueva de `fuentes/voz/` y las palabras de `guion.md`, salvo que el
    estilo dé las suyas (`voz`, `palabras`).
    """
    if mal := mal_escrito(datos):
        sys.exit(f"✗ {mal[0]}")
    if not datos.get("monetizar"):
        return
    if video:
        return al_final(video)
    voz = voz or max((Path(proyecto) / "fuentes" / "voz").glob("*.wav"), key=lambda p: p.stat().st_mtime, default=None)
    if palabras is None:
        from momentos import palabras_de, texto_guion  # aquí: este archivo también se corre solo, sobre un video
        palabras = len(palabras_de(texto_guion(Path(proyecto))))
    antes(palabras, voz, portada=vertical, respiro=respiro)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    if len(sys.argv) != 2 or sys.argv[1].startswith("--"):
        sys.exit(__doc__)
    archivo = Path(sys.argv[1])
    if not archivo.is_file():
        sys.exit(f"✗ No está {archivo}.")
    s = medir(archivo)
    if mal := falla(s, archivo.name):
        sys.exit(f"✗ {mal}")
    print(f"✓ {archivo.name} dura {s:.2f} s: dentro de los {SEGUNDOS[0]} a {SEGUNDOS[1]} s para monetizar")


if __name__ == "__main__":
    main()
