"""dibujos.py — los dibujos de trazo de un caso: las cosas que se encontraron y lo que identifica cada pieza del tablero.

Van en un cuadro de 64×64, de trazo, con el color de quien los pone (`currentColor`).
"""

OBJETOS = {
    "llave": '<circle cx="19" cy="22" r="10"/><path d="M27 29L52 54M42 44l7-7M49 51l6-6"/>',
    "telefono": '<path d="M7 25C7 10 57 10 57 25V31H45V24H19V31H7ZM18 31L11 56H53L46 31"/><circle cx="32" cy="43" r="8"/><circle cx="32" cy="43" r="2"/>',
    "movil": '<rect x="19" y="5" width="26" height="54" rx="5"/><path d="M19 15H45M19 47H45M30 53h4"/>',
    "pasaporte": '<rect x="13" y="6" width="38" height="52" rx="3"/><circle cx="32" cy="27" r="10"/><path d="M22 27H42M32 17C26 23 26 31 32 37 38 31 38 23 32 17M22 47H42"/>',
    "coche": '<path d="M6 42V32l8-3 7-12H43l8 12 7 3V42Z"/><circle cx="18" cy="44" r="6"/><circle cx="46" cy="44" r="6"/><path d="M16 29H50M32 17V29"/>',
    "barca": '<path d="M5 40H59L51 54H13ZM31 40V8L52 34H31M31 14L14 34H31"/>',
    "carta": '<rect x="6" y="14" width="52" height="37" rx="2"/><path d="M6 17L32 37 58 17"/>',
    "nota": '<path d="M12 6H42L53 17V58H12ZM42 6V17H53M20 28H45M20 37H45M20 46H36"/>',
    "reloj": '<circle cx="32" cy="32" r="16"/><path d="M32 22V32L39 36M24 17L26 4H38L40 17M24 47L26 60H38L40 47"/>',
    "casa": '<path d="M6 30L32 8 58 30M13 25V56H51V25M26 56V38H38V56"/>',
    "huella": '<path d="M15 45C11 25 20 11 32 11S53 25 49 45M22 50C18 33 23 20 32 20S46 33 42 50M29 54C26 41 27 30 32 30S38 41 35 54"/>',
    "camara": '<rect x="5" y="17" width="54" height="36" rx="4"/><circle cx="32" cy="35" r="11"/><path d="M20 17L24 9H40L44 17M50 25h2"/>',
    "bolso": '<path d="M9 25H55L51 57H13ZM21 25C21 5 43 5 43 25M27 36H37"/>',
    "zapato": '<path d="M7 50V22L21 26C25 36 36 37 47 40 55 42 58 46 58 50ZM24 35L30 28M31 38L37 31"/>',
    "linterna": '<path d="M5 24H36V40H5ZM36 20L46 14V50L36 44ZM52 32H60M51 22L57 18M51 42L57 46M16 24V28H24V24"/>',
    "cinta": '<rect x="5" y="14" width="54" height="37" rx="3"/><circle cx="21" cy="32" r="7"/><circle cx="43" cy="32" r="7"/><path d="M28 32H36M16 51L20 44H44L48 51"/>',
    "dinero": '<rect x="5" y="17" width="54" height="31" rx="2"/><circle cx="32" cy="32.5" r="8"/><path d="M13 25V40M51 25V40"/>',
    "libro": '<path d="M32 15C24 9 14 9 6 12V52C14 49 24 49 32 55 40 49 50 49 58 52V12C50 9 40 9 32 15ZM32 15V55"/>',
    "maleta": '<rect x="6" y="19" width="52" height="36" rx="4"/><path d="M23 19V10H41V19M17 19V55M47 19V55"/>',
    "puerta": '<path d="M12 58V6H46V58M5 58H59M20 58V14H46"/><circle cx="40" cy="35" r="2"/>',
    "ropa": '<path d="M22 8L6 18 12 30 19 26V56H45V26L52 30 58 18 42 8C40 16 24 16 22 8Z"/>',
    "ticket": '<path d="M14 5H50V59L44 54 38 59 32 54 26 59 20 54 14 59ZM22 17H42M22 27H42M22 37H34"/>',
    "cuadro": '<path d="M6 12H58V54H6ZM13 19H51V47H13ZM24 12L32 4 40 12M13 42L25 31 33 38 41 27 51 36"/>',
    "sello": '<path d="M32 7C39 5 43 11 49 14C56 18 55 25 57 32C59 40 53 44 49 50C44 57 38 55 31 57C23 58 20 52 14 48C7 43 9 37 7 31C6 23 12 20 16 14C20 8 25 9 32 7Z"/><circle cx="32" cy="32" r="15"/><path d="M25 38V27L32 35 39 27V38"/>',
}
# Lo que lleva una pieza del tablero o una ficha si no tiene otro dibujo.
SENAS = {
    "persona": '<circle cx="32" cy="21" r="12"/><path d="M9 58C9 42 19 37 32 37S55 42 55 58"/>',
    "lugar": '<path d="M32 59C17 40 12 32 12 24A20 20 0 0 1 52 24C52 32 47 40 32 59Z"/><circle cx="32" cy="24" r="7"/>',
    "prueba": '<path d="M12 18L22 8H52V56H12Z"/><circle cx="23" cy="19" r="3"/><path d="M22 33H43M22 43H37"/>',
    "hora": '<circle cx="32" cy="32" r="25"/><path d="M32 16V32L43 39"/>',
}


def dibujo(nombre: str, clase: str = "") -> str:
    return f'<svg class="exp-dibujo {clase}" viewBox="0 0 64 64">{OBJETOS.get(nombre) or SENAS[nombre]}</svg>'
