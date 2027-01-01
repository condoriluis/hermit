# El aspecto `mundo`

Los datos contados con cosas en un lugar en 3D. `--revisa` cuenta: en la escena hay exactamente lo que dice la tabla.

## Cuándo

Para ciudades, tráfico, dinero, casa, energía y tecnología: lo que se puede **contar con algo que todos conocen**. Una carrera
de años, un mapa o un total partido se entienden mejor en los otros aspectos. Una gráfica (`ranking`, `linea`, `duelo`…) también
cabe aquí, sobre el lugar borroso: una por video, como mucho.

## El video entero

```json
{"aspecto": "mundo", "lugar": "campo", "hora": ["dia", "noche"], "color": "amarillo"}
```

- `lugar`: `ciudad`, `puerto` o `campo`. `hora`: `dia`, `tarde`, `ocaso` o `noche`; con dos, avanza durante el video.
  El momento que abre una forma puede llevar la suya: un cambio de luz separa las escenas.
- `color`, el de la cifra: `amarillo`, `coral`, `celeste` o `lima`. Cambia lugar, hora y color de un video a otro.

## Las formas

| `forma` | Se ve | Lleva |
|---|---|---|
| `paisaje` | El lugar, con el título | `titulo` |
| `multitud` | Una cifra, cosa por cosa | `tabla`, `fila`, `objeto` y `cada`, `por` o `de` |
| `grupos` | Dos o tres cifras, con la misma cosa | `tabla`, `filas`, `objeto` y `cada` o `de` |
| `escala` | Cosas distintas a su tamaño de verdad | `objeto`: `{"bus": "bus", "autos": "auto"}` |
| `cifra` | La cifra sobre algo del lugar | `con`: `gasolinera`, `estacion`, `mercado`, `dinero`, `hogar` o `cosecha` |
| `tarjeta` | Una pregunta enorme sobre el lugar | `texto`, `destaca` (las palabras en color), `sub`, `objeto` (uno solo, del alto de un edificio; el foco se prende) |

- `objeto`: `persona`, `auto`, `bus`, `camion`, `casa`, `edificio`, `arbol`, `moneda`, `billete`, `telefono`, `foco`,
  `refrigerador`, `antena`; `molino` solo en el campo; `lancha` y `ferry` solo en el puerto.
- `cada: 1000`: cada cosa vale mil, y la escala se lee en pantalla. `por: 5`: van de cinco en cinco. `de: 100`: se ven las
  cien y se encienden las que cuentan («74 de cada 100»). Es lo que mejor se entiende de un porcentaje.
- Lo que no sale en cosas enteras no pasa: `--revisa` propone la escala que sí.

## Que cada momento sea otra idea

La cámara camina entre las cosas, a la altura de quien pasa, con la cifra en un letrero del lugar; sube solo para que se
vea la cuenta completa, y cambia cada dos a cuatro segundos. Lo demás lo pones con la voz:

- En una `multitud` con `de`, un momento **sin `forma`** y con otra `fila` cambia el letrero y las que se encienden. Cabe
  uno por segundo: «Argentina, 58. Perú, 36. Chile, 34».
- En `grupos`, `"enfoca": ["mx"]` camina entre los de ese grupo cuando la voz lo nombra.
- `letrero`: una palabra en vez de la cifra, hasta 12 letras («HOY», «SIN LUZ»).

Empieza con una `tarjeta` de tres a seis palabras y una en `destaca`. Evita a la
gente de cerca: es lo menos fino de la escena.

El render va repartido entre varios navegadores, los que quepan en la computadora; sin tarjeta de video, un minuto de video
tarda de 15 a 25.
