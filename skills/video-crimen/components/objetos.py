"""objetos.py — las cosas de un caso con cuerpo, para cuando se ven de cerca: cada una es una pila de partes con su material, y un
filtro de luz les da el bulto (la lámpara está arriba a la izquierda, como en la mesa). En las piezas chicas va el dibujo de trazo
de `dibujos.py`. Mismo cuadro: 64×64.
"""

import math

# Las partes de cada cosa, de abajo arriba: (material, formas). Sin relieve: `raya` y `hueco`.
_aro = lambda x, y, r, n, t, desde=0.0: "".join(
    f'<circle cx="{x + r * math.cos(desde + k * math.tau / n):.2f}" cy="{y + r * math.sin(desde + k * math.tau / n):.2f}" r="{t}"/>' for k in range(n))
_rayas = lambda x, y, w, n, paso: f'<path d="{"".join(f"M{x} {y + k * paso:.1f}h{w * (0.62 if k == n - 1 else 1):.1f}" for k in range(n))}"/>'

COSAS: dict[str, list[tuple[str, str]]] = {
    "telefono": [
        ("cuerpo", '<path d="M18 31C18 27 20 25 23 25H41C44 25 46 27 46 31L55 52C56 56 54 58 51 58H13C10 58 8 56 9 52Z"/>'),
        ("cuerpo", '<path d="M20 27V20H25V25H39V20H44V27Z"/>'),
        ("cuerpo", '<path d="M5 22C4 13 15 8 32 8S60 13 59 22C59 25 57 27 54 27H48C45 27 44 25 44 22 44 18 40 17 32 17S20 18 20 22C20 25 19 27 16 27H10C7 27 5 25 5 22Z"/>'),
        ("metal", '<circle cx="32" cy="42.5" r="12.6"/>'), ("hueco", _aro(32, 42.5, 9, 10, 1.75, 0.5)), ("papel", '<circle cx="32" cy="42.5" r="5"/>'),
        ("raya", '<path d="M29.5 41.5H34.5M29.5 43.8H33"/>')],
    "llave": [
        ("laton", '<path fill-rule="evenodd" d="M17 8A13 13 0 1 1 16.9 8ZM17 14.5A6.5 6.5 0 1 0 17.1 14.5Z"/>'),
        ("laton", '<path d="M23.5 31.5L28.5 26.5 58 56 53 61Z"/>'), ("laton", '<path d="M41 49L36.5 53.5 39.5 56.5 44 52ZM47 55L42 60 45 63 50 58Z"/>'),
        ("laton", '<path d="M24 29L31 22 34.5 25.5 27.5 32.5Z"/>')],
    "movil": [("oscuro", '<rect x="17" y="3" width="30" height="58" rx="5"/>'), ("vidrio", '<rect x="19.5" y="9" width="25" height="43" rx="1"/>'),
              ("metal", '<circle cx="32" cy="56.5" r="2.4"/>'), ("raya", '<path d="M28 6H36"/>')],
    "pasaporte": [("cuero", '<rect x="12" y="4" width="40" height="56" rx="3"/>'), ("papel", '<path d="M52 7L54 8V58L51 60Z"/>'),
                  ("oro", '<circle cx="32" cy="27" r="10.5"/>'), ("cuero", '<circle cx="32" cy="27" r="8.4"/>'),
                  ("dorado", '<path d="M23.6 27H40.4M32 18.6V35.4M32 18.6C26 24 26 30 32 35.4 38 30 38 24 32 18.6M22 11H42M24 47H40M27 51H37"/>')],
    "coche": [
        ("cuerpo", '<path d="M4 44V34C4 31 7 30 13 29L20 17C21 15 23 14 26 14H39C42 14 44 15 46 17L53 28C58 29 60 31 60 35V44Z"/>'),
        ("vidrio", '<path d="M18 28L23 19C24 18 25 17.5 26.5 17.5H31V28ZM34 17.5H39C41 17.5 42 18 43 19L48.5 28H34Z"/>'),
        ("oscuro", '<circle cx="17" cy="45" r="8"/><circle cx="47" cy="45" r="8"/>'), ("metal", '<circle cx="17" cy="45" r="4"/><circle cx="47" cy="45" r="4"/><rect x="2" y="39.5" width="8" height="3.4" rx="1.5"/><rect x="54" y="39.5" width="8" height="3.4" rx="1.5"/>'),
        ("papel", '<circle cx="57" cy="34.5" r="2.4"/>'), ("raya", '<path d="M32.5 29V42M36 32H40"/>')],
    "barca": [("madera", '<path d="M30.5 5H33.5V42H30.5Z"/>'), ("tela", '<path d="M35 9C46 17 52 26 53 36H35Z"/><path d="M29 14C20 21 14 29 12 36H29Z"/>'),
              ("madera", '<path d="M4 40H60C58 50 54 56 49 58H15C10 56 6 50 4 40Z"/>'), ("cuerpo", '<path d="M3 38H61V42.5H3Z"/>'), ("raya", '<path d="M8 48H56M12 53.5H52"/>')],
    "carta": [("papel", '<rect x="4" y="13" width="56" height="39" rx="1.5"/>'), ("papel", '<path d="M4 52L27 31H37L60 52Z"/>'), ("papel", '<path d="M4 14.5C4 13.5 5 13 6 13H58C59 13 60 13.5 60 14.5L34.5 36C33 37 31 37 29.5 36Z"/>'),
              ("cera", '<circle cx="32" cy="35.5" r="5.4"/>')],
    "nota": [("papel", '<path d="M11 4H43L54 15V60H11Z"/>'), ("papel", '<path d="M43 4L54 15H43Z"/>'), ("raya", _rayas(18, 24, 29, 5, 7))],
    "reloj": [("cuero", '<path d="M24 20L25.5 2H38.5L40 20ZM24 44L25.5 62H38.5L40 44Z"/>'), ("metal", '<circle cx="32" cy="32" r="17.5"/><rect x="48.5" y="30" width="4" height="4" rx="1"/>'),
              ("papel", '<circle cx="32" cy="32" r="13.6"/>'), ("hueco", _aro(32, 32, 11.2, 12, 0.65)), ("raya", '<path d="M32 22.5V32L38.5 36"/>')],
    "casa": [("madera", '<path d="M11 27H53V58H11Z"/>'), ("oscuro", '<path d="M44 9H50V22H44Z"/>'), ("cera", '<path d="M32 5L61 29 57 33 32 13 7 33 3 29Z"/>'),
             ("oscuro", '<path d="M27 38H37V58H27Z"/>'), ("luz", '<path d="M15.5 35H23V43H15.5ZM41 35H48.5V43H41Z"/>'), ("raya", '<path d="M19.2 35V43M15.5 39H23M44.7 35V43M41 39H48.5"/>')],
    "huella": [("papel", '<rect x="7" y="3" width="50" height="58" rx="2"/>'),
               ("tinta", '<path d="M16 42C12 22 21 11 32 11S52 22 48 42M20 47C16 27 23 16 32 16S48 27 44 47M24.5 50C20.5 32 25 21 32 21S43.5 32 39.5 50M28.5 52C25.5 38 27.5 26 32 26S38.5 38 35.5 52M32 32V50"/>')],
    "camara": [("oscuro", '<path d="M21 17L25 9H39L43 17Z"/>'), ("metal", '<rect x="4" y="15" width="56" height="39" rx="4"/>'), ("oscuro", '<path d="M4 23H60V47H4Z"/>'), ("metal", '<circle cx="32" cy="35" r="14.5"/>'),
               ("oscuro", '<circle cx="32" cy="35" r="12"/>'), ("vidrio", '<circle cx="32" cy="35" r="8"/>'), ("metal", '<rect x="47" y="11" width="8" height="5" rx="1.5"/>'), ("luz", '<rect x="49" y="17.5" width="7" height="4" rx="1"/>')],
    "bolso": [("cuero", '<path fill-rule="evenodd" d="M18 27C18 0 46 0 46 27H41.5C41.5 7 22.5 7 22.5 27Z"/>'), ("cuero", '<path d="M8 24H56L53 56C53 58 51 60 49 60H15C13 60 11 58 11 56Z"/>'),
              ("cuero", '<path d="M8 24H56L54 40C46 44 18 44 10 40Z"/>'), ("laton", '<rect x="28.5" y="37" width="7" height="8" rx="1.5"/>'), ("puntada", '<path d="M13 46L14.5 57H49.5L51 46"/>')],
    "zapato": [("oscuro", '<path d="M4 50H61V55C61 57 60 58 58 58H37L32 55H16V58H6C5 58 4 57 4 56Z"/>'), ("cuero", '<path d="M5 51V21C10 25 17 25 22 22 25 33 35 36 46 38 56 40 61 45 61 51Z"/>'),
               ("cuero", '<path d="M42 37.3C55 38.6 61 44 61 51H46C41 47 40 41 42 37.3Z"/>'), ("hueso", '<path d="M24 32L31 27M28 35L35 30M33 37L39 32.5"/>')],
    "linterna": [("metal", '<path d="M3 26C3 24 4 23 6 23H38V41H6C4 41 3 40 3 38Z"/>'), ("metal", '<path d="M36 23L48 14C50 13 52 14 52 16V48C52 50 50 51 48 50L36 41Z"/>'),
                 ("luz", '<path d="M52 16C56 22 56 42 52 48Z"/>'), ("oscuro", '<rect x="17" y="21" width="9" height="4.6" rx="2"/>'), ("raya", '<path d="M8 23V41M11 23V41M14 23V41M29 23V41M32 23V41"/>')],
    "cinta": [("oscuro", '<rect x="3" y="12" width="58" height="41" rx="3"/>'), ("papel", '<rect x="8" y="16" width="48" height="25" rx="1.5"/>'), ("oscuro", '<rect x="14" y="25" width="36" height="13" rx="6.5"/>'),
              ("hueso", '<circle cx="21.5" cy="31.5" r="4.6"/><circle cx="42.5" cy="31.5" r="4.6"/>'), ("hueco", _aro(21.5, 31.5, 2.6, 6, 0.8) + _aro(42.5, 31.5, 2.6, 6, 0.8)),
              ("oscuro", '<path d="M15 53L18.5 45H45.5L49 53Z"/>'), ("raya", '<path d="M12 20.5H52"/>')],
    "dinero": [("billete", '<path d="M3 24L57 16 61 42 7 50Z"/>'), ("billete", '<rect x="4" y="19" width="56" height="30" rx="1"/>'), ("raya", '<path d="M8 23H56V45H8Z"/><circle cx="32" cy="34" r="8.5"/><path d="M13 28V40M51 28V40"/>'),
               ("papel", '<path d="M26 18.5H38V49.5H26Z"/>')],
    "libro": [("cuero", '<path d="M12 4H50C52 4 53 5 53 7V55H16C13 55 11 57 11 59V8C11 6 11 4 12 4Z"/>'), ("papel", '<path d="M15 55H53V61H15C11 61 11 55 15 55Z"/>'), ("cuero", '<path d="M11 6H17V55C13 55 11 57 11 59Z"/>'),
              ("dorado", '<path d="M23 12H47V46H23ZM28 20H42M31 25H39M14 14H16M14 20H16M14 46H16"/>')],
    "maleta": [("cuero", '<path fill-rule="evenodd" d="M22 18V11C22 8 24 7 26 7H38C40 7 42 8 42 11V18H38V11H26V18Z"/>'), ("cuero", '<rect x="4" y="17" width="56" height="41" rx="4"/>'),
               ("oscuro", '<path d="M13.5 17H18.5V58H13.5ZM45.5 17H50.5V58H45.5Z"/>'), ("laton", '<rect x="12.5" y="32" width="7" height="8" rx="1.2"/><rect x="44.5" y="32" width="7" height="8" rx="1.2"/>'),
               ("laton", '<path d="M4 24V21C4 18.500 5.500 17 8 17H11ZM60 24V21C60 18.500 58.500 17 56 17H53ZM4 51V54C4 56.500 5.500 58 8 58H11ZM60 51V54C60 56.500 58.500 58 56 58H53Z"/>')],
    "puerta": [("oscuro", '<path d="M9 2H55V62H9Z"/>'), ("madera", '<path d="M13 6H51V62H13Z"/>'), ("madera", '<path d="M18 11H30V31H18ZM34 11H46V31H34ZM18 37H30V56H18ZM34 37H46V56H34Z"/>'), ("laton", '<circle cx="48" cy="34" r="2.6"/>')],
    "ropa": [("tela", '<path d="M22 6L5 15 1 44 10 46 14 27V60H50V27L54 46 63 44 59 15 42 6 32 16Z"/>'), ("tela", '<path d="M22 6L32 30 25 34 17 12ZM42 6L32 30 39 34 47 12Z"/>'), ("puntada", '<path d="M32 31V59"/>'), ("hueco", '<circle cx="35" cy="38" r="1.2"/><circle cx="35" cy="46" r="1.2"/><circle cx="35" cy="54" r="1.2"/>')],
    "ticket": [("papel", '<path d="M13 3H51V60L46.200 56 41.500 60 36.700 56 32 60 27.200 56 22.500 60 17.700 56 13 60Z"/>'), ("raya", '<path d="M23 10H41M18 18H46M18 24H46M18 30H38M18 40H30M39 40H46"/>'), ("tinta", '<path d="M19 47V52M22 47V52M24 47V52M28 47V52M31 47V52M33 47V52M37 47V52M40 47V52M44 47V52"/>')],
    "cuadro": [("laton", '<path fill-rule="evenodd" d="M2 7H62V58H2ZM11 16V49H53V16Z"/>'), ("lienzo", '<rect x="10" y="15" width="44" height="35"/>'), ("tela", '<path d="M10 41C18 33 24 36 30 39 38 30 46 31 54 36V50H10Z"/>'),
               ("oscuro", '<path d="M10 46C22 40 38 46 54 42V50H10Z"/>'), ("luz", '<circle cx="43" cy="23" r="3.2"/>'), ("dorado", '<path d="M5.500 10.500H58.500V54.500H5.500Z"/>')],
    "sello": [("cera", '<path d="M32 4C40 2 44 9 51 12 59 16 57 24 60 32 62 41 55 45 51 52 46 60 39 57 31 60 22 61 19 54 12 50 4 45 7 38 4 31 3 22 10 19 15 12 19 6 25 6 32 4Z"/>'),
              ("cera", '<circle cx="32" cy="32" r="19"/>'), ("cera", '<circle cx="32" cy="32" r="15.500"/>'), ("grabado", '<path d="M24 40V24L32 34 40 24V40"/>')],
}
SIN_RELIEVE = ("raya", "hueco", "tinta", "dorado", "puntada", "hueso", "grabado")


def cosa(nombre: str, i: str, partes: list | None = None) -> str:
    """Una cosa con su material y su bulto. `i`: un id libre, para su filtro. `partes`: las suyas, si no es una de `COSAS`."""
    luz = (f'<filter id="{i}" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="0.95" result="a"/>'
           '<feDiffuseLighting in="a" surfaceScale="2.600" diffuseConstant="1.120" lighting-color="#fff6e6" result="d"><feDistantLight azimuth="232" elevation="55"/></feDiffuseLighting>'
           '<feComposite in="SourceGraphic" in2="d" operator="arithmetic" k1="1" result="c"/>'
           '<feSpecularLighting in="a" surfaceScale="2.600" specularConstant="0.750" specularExponent="46" lighting-color="#fff" result="s"><feDistantLight azimuth="232" elevation="48"/></feSpecularLighting>'
           '<feComposite in="s" in2="SourceAlpha" operator="in" result="s"/><feComposite in="c" in2="s" operator="arithmetic" k2="1" k3="0.850"/>'
           '<feComposite in2="SourceAlpha" operator="in"/></filter>')
    partes = "".join(f'<g class="exp-o-{m}"{"" if m in SIN_RELIEVE else f""" filter="url(#{i})" """}>{d}</g>' for m, d in partes or COSAS[nombre])
    return f'<svg class="exp-dibujo exp-de-bulto" viewBox="-2 -2 68 68">{luz}{partes}</svg>'


def cordon(x: float, y: float, dx: float, dy: float, vueltas: int = 26, r: float = 13) -> str:
    """El cable rizado de un teléfono, de (x, y) a (x + dx, y + dy), con su comba."""
    pasos = vueltas * 12
    fuera = []
    for k in range(pasos + 1):
        f, a = k / pasos, k / 12 * math.tau
        cx, cy = x + dx * f + 90 * math.sin(math.pi * f), y + dy * f
        fuera.append(f"{'M' if not k else 'L'}{cx + r * 1.5 * math.cos(a):.1f} {cy + r * math.sin(a):.1f}")
    return "".join(fuera)
