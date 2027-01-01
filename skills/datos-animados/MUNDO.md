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
| `tarjeta` | Una pregunta enorme sobre el lugar | `texto`, `destaca` (las palabras en color), `sub`, `objeto` (uno solo, del alto de un edificio; al `foco` lo prende alguien en el primer segundo; con `viene: "termica"` se ve la planta de la que le llega la luz, y en la última tarjeta lo apaga) |

### Las que explican por qué

En la ciudad o en el campo. Cada cosa va en proporción desde cero; con «%», lleno es 100.

| `forma` | Se ve | Lleva |
|---|---|---|
| `desfile` | De 2 a 8 filas, cada una en su tanque; la cámara pasa junto a ellos y corta a cada uno desde otro lado | `tabla`, `filas`, `objeto`: `tanque` o `foco` |
| `causa` | De dónde sale algo y a dónde llega, por cables tan gruesos como su parte | `filas` (1 a 3), `origenes`: `{"gas": "termica"}` (`termica`, `rio`, `viento`, `sol`), `objeto`: `foco` o `casa` |
| `mesa` | Dos o tres frascos sobre una mesa | `filas`, `objeto`: `monedas` o `luz` |
| `interior` | Una casa abierta, cada cuarto del color de lo que gasta | `filas` (2 a 4), `cuartos`: `{"clima": "recamara"}` (`sala`, `cocina`, `recamara`, `lavado`), `vista`: `calor` o `normal` |
| `relieve` | Un mapa con cada país tan alto como su dato | `filas` con el código del país (`MX`) |

En todas, un momento sin `forma` y con `"enfoca": ["ar"]` lleva la cámara a esa fila. Si la voz dice el nombre
de una fila tal como está en `datos.json`, la cámara corta a ella sola, sin otro momento. Al llegar pasa algo: el tanque baja
del nivel del anterior al suyo, el frasco se llena, el país se levanta.

- `gesto`, en una `cifra`: reacciona alguien de cerca y, en el plano que sigue, su cara llena el cuadro. `senala`, `sorpresa`, `abanica`, `piensa`, `celebra` o
  `preocupa`.
- `destaca`, en cualquier momento con `titulo`: las palabras que se pintan del color del video.
- `objeto`: `persona`, `auto`, `bus`, `camion`, `casa`, `edificio`, `arbol`, `moneda`, `billete`, `telefono`, `foco`,
  `refrigerador`, `antena`; `molino` solo en el campo; `lancha` y `ferry` solo en el puerto.
- `cada: 1000`: cada cosa vale mil, y la escala se lee en pantalla. `por: 5`: van de cinco en cinco. `de: 100`: se ven las
  cien y se encienden las que cuentan («74 de cada 100»). Es lo que mejor se entiende de un porcentaje.
- Lo que no sale en cosas enteras no pasa: `--revisa` propone la escala que sí.

## Que cada momento sea otra idea

La cámara camina entre las cosas, a la altura de quien pasa, con la cifra en un letrero del lugar; sube solo para que se
vea la cuenta completa, y **ningún encuadre pasa de tres segundos** (lo mide `--revisa`). Lo demás lo pones con la voz:

- En una `multitud` con `de`, un momento **sin `forma`** y con otra `fila` cambia el letrero y las que se encienden. Hasta
  dos seguidos: una lista de países va en un `desfile`.
- En `grupos`, `"enfoca": ["mx"]` camina entre los de ese grupo cuando la voz lo nombra.
- `letrero`: una palabra en vez de la cifra, hasta 12 letras («HOY», «SIN LUZ»).

**Nunca dos tomas seguidas con la misma composición.** Después de una cuenta, una causa; después de una vista de lejos, alguien
de cerca. `--revisa` no deja repetir la misma escena dos veces seguidas.

## Que se lea

- El título de cada escena se va a los dos segundos y lo que se cuenta crece hasta llenar el cuadro. Bajo él, un solo renglón
  (lo que vale cada cosa: «Tanque lleno = 100 %»); cuando se va, arriba queda solo lo que se mide. La fuente sale una vez por dato, chica, arriba. No pongas más avisos en pantalla.
- El tercio de abajo es de los subtítulos y siempre tiene algo: un muro, un camino, agua, un puesto, siembras. Lo reparte
  el programa, sin repetir y con flores en dos planos a lo más.
- `--revisa` mide con las cámaras del video: si un subtítulo pasa por una cara, unas manos o una cifra, dice en qué momento.
- **Cada frase dice justo lo que dice el dato.** «41 % de la electricidad» son 4 de cada 10 *luces*, no 4 de cada 10
  *casas*. Y 74 % son casi tres cuartos, no «casi todo».

Empieza con una `tarjeta` de tres a seis palabras y una en `destaca`, y que algo pase en el primer segundo. Termina con otra
que le pregunte a quien mira, con la misma cosa: el final empalma con el principio. Y pon al menos a alguien
que reaccione (`gesto`).

El render va repartido entre varios navegadores, los que quepan en la computadora; sin tarjeta de video, un minuto de video
tarda de 15 a 25.
