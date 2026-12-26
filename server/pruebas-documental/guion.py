"""guion.py — los dos proyectos de prueba del documental: lo que «dice» la persona inventada, su archivo dibujado y su
`momentos.json`. Todo es inventado: el valle de Ormes, el lago Nerva, las cifras, las fechas y las páginas.
"""
PUERTO = 47281
WEB = f"http://127.0.0.1:{PUERTO}"

# Una frase por renglón; «|» es la pausa que hace al hablar.
TORRE = """
Esta torre caminó trescientos doce metros. Con el reloj en marcha. Y ninguno de los que la movieron era ingeniero. |
En mil novecientos cincuenta y dos, el valle de Ormes iba a quedar bajo el agua. La presa ya tenía fecha. Las casas se podían dejar. La torre, no. |
Yo crecí oyendo esta historia y siempre pensé que era un cuento. Hasta que encontré el plano. |
Mira lo que hicieron. Primero cortaron la piedra por abajo. Después metieron cuarenta y dos ruedas de vagón. Debajo, dos rieles. Y tiraron con un cabrestante, a mano, vuelta por vuelta. |
El archivo dice que tardaron diecinueve días. Unos dieciséis metros al día. |
La cuarta noche, la torre se inclinó. | Nadie durmió. | Un cantero colgó una plomada y esperó. Tres horas. La torre volvió sola a su sitio. |
El último día tocaron la campana. Y salieron todos: los de arriba, los de abajo, los que decían que no. |
Hoy el valle es un lago. Y la torre sigue ahí, en la orilla, con el mismo reloj. |
Cuando algo te parezca demasiado pesado, acuérdate de ellos. No la levantaron. La movieron. Un metro cada vez.
"""
LAGO = """
Este lago canta. Suena como un cable golpeado, pero es hielo. |
Llevo seis inviernos viniendo al lago Nerva solo para oírlo. De noche baja la temperatura y el hielo se encoge. Y como no puede moverse, se rompe. Cada grieta es un golpe. Y el golpe viaja. |
Aquí está lo raro. Por el hielo, los sonidos agudos corren más que los graves. Así que desde lejos no oyes un golpe. Oyes una nota que cae. |
Para oírla bien, hay que bajar. Abrimos un agujero, sacamos cuarenta y ocho centímetros de hielo y metimos un micrófono. |
La primera noche contamos mil doscientas grietas. Mil doscientas, en once horas. |
Y de pronto, silencio. | Había empezado a nevar. La nieve es una manta: el hielo deja de enfriarse y deja de cantar. |
Por eso lo medimos. Si el lago canta menos, es que el invierno cambió. En seis años, un tercio menos. |
Un lago que suena no es un lago seguro: no lo pises sin preguntar. Pero si una noche lo oyes desde la orilla, quédate un rato. Te está contando el invierno.
"""

# Lo que se dibuja para cada uno: (nombre, escena, opciones). Con `dura`, un clip.
ARCHIVO = {
    "torre": [("torre.jpg", "torre", {}), ("reloj.jpg", "torre", {"punto": [-0.10, 0.07], "acerca": 3.4, "t": 1}), ("casas.jpg", "casas", {}), ("grieta.jpg", "grieta", {}),
              ("noche.jpg", "noche", {}), ("plano.jpg", "plano", {}),
              ("ruedas.mp4", "ruedas", {"dura": 3.6}), ("campo.mp4", "campo", {"dura": 5}), ("cabrestante.mp4", "cabrestante", {"dura": 3.6}),
              ("agua.mp4", "agua", {"dura": 5}), ("campana.mp4", "campana", {"dura": 3.4}), ("hoy.mp4", "hoy", {"dura": 4.2, "lado": 720}), ("rieles.mp4", "rieles", {"dura": 3.4, "lado": 640})],
    "lago": [("lago.jpg", "lago", {}), ("termometro.jpg", "termometro", {}), ("testigo.jpg", "testigo", {}), ("cuaderno.jpg", "cuaderno", {}), ("cabana.jpg", "cabana", {}),
             ("grietas.mp4", "grietas", {"dura": 5}), ("onda.mp4", "onda", {"dura": 5}), ("estrellas.mp4", "estrellas", {"dura": 4.4}), ("hidrofono.mp4", "hidrofono", {"dura": 4}),
             ("perfora.mp4", "perfora", {"dura": 3.4}), ("orilla.mp4", "orilla", {"dura": 4.4}), ("amanecer.mp4", "amanecer", {"dura": 4}), ("nieve.mp4", "cabana", {"dura": 4})],
}


def _archivo(cual: str) -> dict:
    return {n.split(".")[0]: {"archivo": f"fuentes/archivo/{n}"} for n, _, _ in ARCHIVO[cual]}


def _m(palabra: str, ve, **k) -> dict:
    return {"palabra": palabra, "ve": ve, **k}


def _torre() -> dict:
    return {
        "titulo": "El pueblo que movió su torre", "aspecto": "microfilm",
        "material": {**_archivo("torre"), "expediente": {"pagina": f"{WEB}/torre", "marca": "312 metros"},
                     "dias": {"pagina": f"{WEB}/torre", "marca": "19 días"}},
        "momentos": [
            _m("Esta torre caminó", "rieles", grande={"texto": "312 metros", "en": "trescientos"}),
            _m("Con el reloj en marcha", "reloj"),
            _m("Y ninguno de los que la movieron", "cara", mega="ninguno"),
            _m("En mil novecientos cincuenta y dos", "dibujo", dibujo={"fechas": ["1950", "1951", "1952", "1953"], "marca": "1952"}),
            _m("el valle de Ormes", "agua", grande={"texto": "bajo el agua", "tipo": "titulo"}),
            _m("La presa ya tenía fecha", "casas"),
            _m("La torre, no", "torre", mira={"en": "no", "punto": [0.46, 0.45]}),
            _m("Yo crecí oyendo esta historia", "cara"),
            _m("Hasta que encontré", "plano", mira={"en": "plano", "punto": [0.45, 0.5]}),
            _m("Mira lo que hicieron", "cara"),
            _m("Primero cortaron la piedra", "grieta"),
            _m("Después metieron", "dibujo", dibujo={"cuenta": 42, "de": "ruedas de vagón"}),
            _m("Debajo, dos rieles", "ruedas"),
            _m("Y tiraron con un cabrestante", "cabrestante", grande={"texto": "a mano", "tipo": "titulo"}),
            _m("El archivo dice", "dias", marca_en="diecinueve"),
            _m("Unos dieciséis metros al día", "dibujo", dibujo={"trayecto": 16, "de": "metros al día"}),
            _m("La cuarta noche", "noche", grande={"texto": "se inclinó", "tipo": "choque"}),
            _m("Nadie durmió", "negro"),
            _m("Un cantero colgó", "grieta", mira={"en": "plomada", "punto": [0.64, 0.66], "escala": 1.9}),
            _m("Tres horas", "cara"),
            _m("La torre volvió sola", "torre"),
            _m("El último día", "campana"),
            _m("Y salieron todos", ["casas", "campo", "ruedas", "cabrestante", "reloj", "torre"], forma="rafaga"),
            _m("los que decían que no", "cara"),
            _m("Hoy el valle es un lago", "hoy"),
            _m("en la orilla, con el mismo reloj", "reloj"),
            _m("Cuando algo te parezca", "cara"),
            _m("acuérdate de ellos", "campo"),
            _m("No la levantaron", "cara", mega="movieron"),
            _m("Un metro cada vez", "hoy", grande={"texto": "Un metro cada vez", "tipo": "titulo"}),
        ]}


def _lago() -> dict:
    return {
        "titulo": "El lago que canta", "aspecto": "luz",
        "material": {**_archivo("lago"), "registro": {"pagina": f"{WEB}/lago", "marca": "1,200 grietas"},
                     "tercio": {"pagina": f"{WEB}/lago", "marca": "un tercio menos"}},
        "momentos": [
            _m("Este lago canta", "grietas", grande={"texto": "canta", "tipo": "choque"}),
            _m("Suena como un cable", "onda"),
            _m("Llevo seis inviernos", "cara", mega="oírlo"),
            _m("De noche baja la temperatura", "termometro", mira={"en": "temperatura", "punto": [0.5, 0.4]}),
            _m("Y como no puede moverse", "grietas", grande={"texto": "se rompe", "tipo": "clave"}),
            _m("Cada grieta es un golpe", "lago"),
            _m("Y el golpe viaja", "onda"),
            _m("Aquí está lo raro", "cara"),
            _m("los sonidos agudos corren", "onda", mira={"en": "graves", "punto": [0.6, 0.5], "escala": 1.5}),
            _m("Así que desde lejos", "orilla"),
            _m("no oyes un golpe", "lago", mira={"en": "golpe", "punto": [0.5, 0.6]}),
            _m("Oyes una nota que cae", "cara", mega="nota"),
            _m("Para oírla bien", "hidrofono"),
            _m("Abrimos un agujero", "perfora"),
            _m("sacamos cuarenta y ocho", "testigo", mira={"en": "ocho", "punto": [0.5, 0.5]}, grande={"texto": "48 centímetros", "en": "ocho"}),
            _m("y metimos un micrófono", "hidrofono"),
            _m("La primera noche contamos", "registro", marca_en="mil"),
            _m("Mil doscientas, en once horas", "dibujo", dibujo={"barras": [["por hora", 109], ["noche entera", 1200]], "fuente": "1,200 grietas ÷ 11 horas"}),
            _m("Y de pronto", "negro"),
            _m("Había empezado a nevar", "nieve"),
            _m("La nieve es una manta", "cabana", mira={"en": "enfriarse", "punto": [0.5, 0.55]}),
            _m("deja de enfriarse", "termometro"),
            _m("Por eso lo medimos", "cuaderno"),
            _m("Si el lago canta menos", "cara", mega="invierno"),
            _m("En seis años", "tercio", marca_en="tercio"),
            _m("Un lago que suena", "cara"),
            _m("no lo pises sin preguntar", "grietas"),
            _m("Pero si una noche", ["orilla", "cabana", "lago"], forma="serie"),
            _m("quédate un rato", "estrellas"),
            _m("Te está contando el invierno", "amanecer", grande={"texto": "el invierno", "tipo": "titulo"}),
        ]}


def momentos(cual: str, vertical: bool) -> dict:
    return {"torre": _torre, "lago": _lago}[cual]()
