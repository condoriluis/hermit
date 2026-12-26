"""
Las palabras del guion y de la voz, comparadas sin acentos, mayúsculas ni signos. Lo usan hacer.py y reglas.py: está aparte
para que ninguno importe al otro.
"""
import re
import unicodedata


def normal(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower())
    return re.sub(r"[^a-z0-9ñ%$]", "", "".join(c for c in s if unicodedata.category(c) != "Mn"))


def palabras_de(texto: str) -> list[str]:
    return [w for w in (normal(p) for p in texto.split()) if w]


def busca(lista: list[str], frase: str, vez: int) -> int:
    """Dónde empieza `frase` (la vez `vez`) en la lista de palabras, o -1."""
    b = palabras_de(frase)
    vistas = 0
    for i in range(len(lista) - len(b) + 1):
        if lista[i:i + len(b)] == b:
            vistas += 1
            if vistas == vez:
                return i
    return -1
