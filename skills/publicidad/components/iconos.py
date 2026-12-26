"""iconos.py — los signos de una lista de beneficios: de trazo, en una caja de 24. El que no se reconoce no se dibuja."""

ICONOS = {
    "gota": "M12 3c4 5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2-6 6-11z",
    "reloj": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.5 2",
    "frio": "M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5",
    "calor": "M12 3c.5 3.5 4.5 5 4.5 10a4.5 4.5 0 0 1-9 0c0-1.8.7-3 1.7-4 .2 1.5.9 2.3 1.8 2.5C10.5 8.5 11 5.5 12 3zM5 21h14",
    "hoja": "M5 19C4 10 10 4 20 4c0 10-6 16-13 14M5 21c1-5 4-9 9-11",
    "escudo": "M12 3l7.5 3v5.5c0 4.5-3 7.8-7.5 9.5-4.5-1.7-7.5-5-7.5-9.5V6zM8.5 12l2.5 2.5 4.5-5",
    "envio": "M2.5 6h11v10h-11zM13.5 10h4l3.5 3.5V16h-7.5M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    "candado": "M5 11h14v9.5H5zM8 11V8a4 4 0 0 1 8 0v3M12 15v2",
    "corazon": "M12 20C5 15.5 3 12 3 8.8A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 9 1.8C21 12 19 15.5 12 20z",
    "dinero": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM14.8 9c-.5-1-1.5-1.5-2.8-1.5-1.6 0-2.7.8-2.7 2.1 0 3 5.7 1.5 5.7 4.7 0 1.4-1.2 2.3-3 2.3-1.5 0-2.6-.6-3-1.7M12 6v1.5M12 16.5V18",
    "rayo": "M13.5 2.5L5 13.5h6L10 21.5l9-11.5h-6.5z",
    "peso": "M5 20l2-11h10l2 11zM9.5 9a2.5 2.5 0 1 1 5 0",
    "casa": "M3.5 11.5L12 4l8.5 7.5M6 10v10h12V10M10 20v-5.5h4V20",
    "hecho": "M4.5 12.5l5 5L19.5 6.5",
    "caja": "M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5L12 12l8.5-4.5M12 12v9",
    "mapa": "M12 21.5c-4-4.5-6.5-7.5-6.5-11a6.5 6.5 0 0 1 13 0c0 3.5-2.5 6.5-6.5 11zM12 13a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    "calendario": "M4 6h16v14.5H4zM4 10.5h16M8 3.5V8M16 3.5V8",
    "persona": "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20.5c.8-4 4-6 8-6s7.2 2 8 6",
    "herramienta": "M14.5 6.5a4 4 0 0 1 5-1.5l-2.5 2.5 1.5 1.5L21 6.5a4 4 0 0 1-5.5 4.5L7 19.5 4.5 17 13 8.5a4 4 0 0 1 1.5-2z",
}


def icono(nombre: str | None, lado: int, grueso: float = 1.8) -> str:
    d = ICONOS.get(nombre or "")
    return (f'<svg class="an-ico" width="{lado}" height="{lado}" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            f'stroke-width="{grueso}" stroke-linecap="round" stroke-linejoin="round"><path d="{d}"/></svg>') if d else ""
