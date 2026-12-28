"""fijos.py — las palabras que pone el estilo y no el guion, en español y en inglés, en una sola tabla."""
from datetime import date

PALABRAS = {
    "antes": ("Antes", "Before"),
    "despues": ("Después", "After"),
    "fuente": ("Fuente", "Source"),
    "pagado": ("testimonio pagado", "paid testimonial"),
    "hasta": ("Hasta el {}", "Until {}"),
}
MESES = (("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"),
         ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"))


def dice(cual: str, lengua: str = "es") -> str:
    return PALABRAS[cual][lengua == "en"]


def fecha(iso: str, lengua: str = "es") -> str:
    """«31 de enero» o «January 31»: el año lo lleva el hecho, y el aviso si hace falta."""
    d = date.fromisoformat(iso)
    mes = MESES[lengua == "en"][d.month - 1]
    return f"{mes} {d.day}" if lengua == "en" else f"{d.day} de {mes}"


def hasta(iso: str, lengua: str = "es") -> str:
    return dice("hasta", lengua).format(fecha(iso, lengua))
