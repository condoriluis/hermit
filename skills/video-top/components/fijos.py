"""fijos.py — las palabras que pone el estilo y no el agente, por idioma. `top.json` lo dice en `idioma`; sin él, es-419."""

FIJOS = {
    "es-419": {
        "ordena": "Se ordena por", "cada_uno": "Cada uno en lo suyo", "seleccion": "Es una selección", "sello": "Selección", "fuente": "Fuente: {}",
        "queda": "Queda", "fuera": "Fuera", "pista": "Pista {} de {}", "contra": "contra", "gana": "Gana", "gana_menor": "Gana el menor",
        "ilustra": "Imagen ilustrativa", "numero": "Número {}", "duelo": "{} contra {}",
    },
    "en": {
        "ordena": "Ranked by", "cada_uno": "Each at its own thing", "seleccion": "It's a selection", "sello": "Selection", "fuente": "Source: {}",
        "queda": "Stays", "fuera": "Out", "pista": "Clue {} of {}", "contra": "versus", "gana": "Wins", "gana_menor": "Lowest wins",
        "ilustra": "Illustrative image", "numero": "Number {}", "duelo": "{} versus {}",
    },
}


def fijos(datos: dict) -> dict[str, str]:
    return FIJOS[datos.get("idioma") or "es-419"]
