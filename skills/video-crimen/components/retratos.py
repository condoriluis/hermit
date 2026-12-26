"""retratos.py — quien no tiene foto con permiso sale como una silueta de archivo, a contraluz y de perfil, con el pelo y la ropa de su época. No lleva rasgos: nadie sabe por ella cómo era su cara.
"""

CABEZA = ('M150 76C186 70 212 88 216 119C217 129 214 135 218 143L230 166C232 171 226 173 222 173C222 179 225 182 223 187C221 190 223 194 221 199C223 209 218 218 206 219'
          'C196 220 188 217 181 213L184 262L108 266C116 232 104 210 100 182C92 130 108 82 150 76Z')
# El pelo de cada uno.
PELOS = {
    "corto": '<path d="M220 121C212 100 199 98 186 101C180 116 171 122 166 134L162 160C151 158 148 170 152 182L146 208C120 206 95 190 91 158C84 100 112 62 156 62C196 60 221 86 220 121Z"/>',
    "melena": '<path d="M220 118C212 98 197 97 184 105C172 122 169 152 169 182C169 218 160 250 148 274C120 290 82 284 70 264C82 232 78 200 80 160C82 96 112 57 158 58C198 58 222 86 220 118Z"/>',
    "mono": '<ellipse cx="80" cy="134" rx="31" ry="28"/><path d="M220 120C211 99 197 99 183 107C172 128 160 152 138 174C114 180 97 168 94 148C90 96 116 60 156 60C196 58 221 86 220 120Z"/>',
    "rizado": ''.join(f'<circle cx="{x}" cy="{y}" r="{r}"/>' for x, y, r in ((196, 88, 25), (170, 72, 28), (138, 74, 29), (110, 94, 29), (92, 124, 28), (88, 156, 27), (98, 186, 25), (120, 204, 22), (138, 126, 38), (144, 168, 20))),
}
TOCADOS = {
    "sombrero": '<path d="M102 98C100 50 118 32 160 36C198 32 214 52 214 94Z"/><path class="exp-s-cinta" d="M102 84C140 74 180 74 214 82V96C180 88 138 88 102 98Z"/><path d="M62 108C96 84 224 76 270 104C272 116 246 116 216 108C180 99 132 101 104 111C84 118 64 118 62 108Z"/>',
    "gorra": '<path d="M88 112C74 66 112 44 160 46C206 44 232 64 222 104C178 92 128 96 88 112Z"/><path class="exp-s-cinta" d="M92 118C132 100 180 98 221 106V118C180 110 134 112 94 130Z"/><path d="M204 112C232 108 256 114 266 130C246 134 222 128 204 124Z"/>',
}
SILUETAS = (*PELOS, *TOCADOS)
HOMBROS = '<path class="exp-s-ropa" d="M6 400C8 332 48 292 112 262C128 278 168 278 186 258C246 284 316 318 324 400Z"/>'
# Lo que lleva puesto en cada época, sobre los hombros.
ROPAS = {
    "hemeroteca": '<path class="exp-s-cuello" d="M106 268L104 236C130 250 166 250 188 232L190 262C166 284 128 284 106 268Z"/><path class="exp-s-solapa" d="M108 262L88 280 122 400H150L128 330ZM188 258L214 276 186 400H158L172 330Z"/>',
    "archivador": '<path class="exp-s-cuello" d="M104 262L84 300 134 318 150 284 166 318 214 294 190 256C170 274 128 276 104 262Z"/><path class="exp-s-solapa" d="M84 296L58 330 118 400H142L130 318ZM214 292L244 324 190 400H162L170 318Z"/>',
    "cinta": '<path class="exp-s-cuello" d="M102 270L106 226C130 238 164 238 186 224L192 262C166 286 126 288 102 270Z"/><path class="exp-s-solapa" d="M146 284H156V400H146ZM22 336L78 300 84 312 20 356ZM312 340L236 296 230 308 316 360Z"/>',
    "pantalla": '<path class="exp-s-solapa" d="M84 282C74 238 98 216 118 226C112 252 176 254 180 222C206 214 226 240 218 276C196 316 108 318 84 282Z"/><path class="exp-s-cuello" d="M126 306L122 366H128L132 308ZM176 304L182 358H188L182 302Z"/>',
    "campo": '<path class="exp-s-solapa" d="M72 292C62 250 92 224 114 234C120 256 172 256 184 230C214 222 236 250 226 288C196 326 104 330 72 292Z"/><path class="exp-s-cuello" d="M146 322H154V400H146ZM60 352H112V358H60ZM196 352H250V358H196Z"/>',
    "sumario": '<path class="exp-s-cuello" d="M106 260L128 312 150 288 172 312 190 256C170 276 128 278 106 260Z"/><path class="exp-s-cinta" d="M142 290H160L166 400H136Z"/><path class="exp-s-solapa" d="M104 262L70 296 128 400H136L126 312ZM192 258L230 290 176 400H166L172 312Z"/>',
}


def silueta(persona: dict, epoca: str, n: int, i: str, chica: bool = False) -> str:
    """El retrato de quien no tiene foto. `n`: qué número hace entre las personas del caso; por él no salen dos iguales. `i`: un id libre."""
    cual = persona.get("silueta") or SILUETAS[n % len(SILUETAS)]
    pelo = PELOS[cual if cual in PELOS else "corto"]
    tocado = TOCADOS[cual] if cual in TOCADOS else ""
    gira = f"translate(330 0) scale(-1 1) rotate({(n * 5) % 7 - 3} 165 260)" if (n + n // len(SILUETAS)) % 2 else f"rotate({(n * 3) % 5 - 2} 165 260)"
    return (f'<svg class="exp-silueta{" exp-chica" if chica else ""}" viewBox="{"28 26 274 274" if chica else "0 0 330 400"}" preserveAspectRatio="xMidYMid slice"><defs>'
            f'<radialGradient id="{i}-f" cx="0.66" cy="0.3" r="0.9"><stop class="exp-s-fondo-1" offset="0"/><stop class="exp-s-fondo-2" offset="1"/></radialGradient>'
            f'<linearGradient id="{i}-l" x1="0.35" x2="1"><stop class="exp-s-canto" offset="0" stop-opacity="0"/><stop class="exp-s-canto" offset="1" stop-opacity="0.85"/></linearGradient>'
            f'<clipPath id="{i}-c"><path d="{CABEZA}"/></clipPath></defs><rect width="330" height="400" fill="url(#{i}-f)"/>'
            f'<g transform="{gira}"><g class="exp-s-sombra" transform="translate(-16 10)">{HOMBROS}<path d="{CABEZA}"/>{pelo}</g>{HOMBROS}<path class="exp-s-piel" d="{CABEZA}"/>'
            f'<g clip-path="url(#{i}-c)"><path d="{CABEZA}" fill="none" stroke="url(#{i}-l)" stroke-width="13"/></g>{ROPAS[epoca]}<g class="exp-s-pelo">{pelo}{tocado}</g></g></svg>'
            '<i class="exp-fibra"></i>')
