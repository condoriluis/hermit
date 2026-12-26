"""
El aspecto de un video explicativo (`aspecto` de momentos.json): los tres ejes y sus opciones. Cómo se dibuja cada una está en
plantilla/src/aspecto.ts; aquí, los nombres, que `hacer.py` comprueba y compara con los videos de al lado (variedad.py de
video-base). `server/explicativo-aspecto.test.ts` comprueba que los dos archivos dicen lo mismo.
"""

EJES = {
    "letras": ("redonda", "cartel", "prensa", "maquina", "pincel"),
    "tarjetas": ("limpia", "papel", "tecnica", "bloque"),
    "cierre": ("tarjeta", "placa", "boleto", "pantalla"),
}


def huella(datos: dict) -> dict:
    """Cómo es un video, para compararlo con sus vecinos: su aspecto y qué se ve en cada momento."""
    orden = []
    for m in datos.get("momentos") or []:
        tarjeta, camara = m.get("tarjeta") or {}, m.get("camara") or {}
        orden.append(tarjeta.get("tipo") or camara.get("plano") or "medio")
    return {"aspecto": datos.get("aspecto"), "orden": orden}
