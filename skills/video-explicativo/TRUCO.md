# El aspecto «truco»

Un truco del huerto, de la cocina o de la casa que **pasa a la vista**, en 3D: la semilla cae y crece, la tierra se abre y se ve la
raíz, el agua cruza el barro. Sirve para lo que se hace con las manos y se comprueba mirando. Nada de código ni de cámara: escribes
tres archivos y `hacer.py` hace lo demás. Hay tres hechos para copiar en [`truco/ejemplos/`](truco/ejemplos/): `milpa`, `olla` y
`cilantro`.

Los pasos son los de SKILL.md (`nuevo.py`, `hacer.py --revisa`, `hacer.py --studio <Voz>`), sin `modelos.py`, sin personaje y
sin `fuentes/investigacion.md`: los hechos van en `hechos.json`.

## Qué truco sirve

- **Se ve.** Algo cambia con las manos o con el tiempo. Si solo se puede decir, es otro aspecto.
- **Es cierto y tiene fuente** (un servicio de extensión agrícola, una universidad, un estudio): búscala antes de escribir. Si dos
  fuentes se contradicen o nadie lo midió, elige otro.
- **No cura ni promete.** Nada de salud, medicina, mezclas ni productos peligrosos, ni «siempre funciona». `hacer.py` lo para.
- Si algo pasa después (la raíz se pudre **tras la cosecha**), la frase dice cuándo.

## guion.md

De 55 a 90 palabras. La primera frase manda hacer algo y se lee entera desde el primer cuadro: 8 palabras o menos («Entierra esta
olla, …»). Frases cortas, una cosa por frase. Al final, una pregunta o «guárdala para…».

## momentos.json

```json
{
  "aspecto": "truco",
  "portada_titulo": "Entierra una olla",
  "lugar": { "es": "huerto" },
  "cosas": {
    "olla": { "es": "olla_barro", "x": 0 },
    "tomate": { "es": "tomate", "x": -1.3, "etapa": 0.45 },
    "regadera": { "es": "regadera" }
  },
  "momentos": [
    { "palabra": "Entierra", "paso": "gancho", "cosa": "olla", "clave": "olla" },
    { "palabra": "Llénala", "paso": "vierte", "en": "olla", "con": "regadera", "hasta": 0.9 },
    { "palabra": "El barro", "paso": "adentro", "cosa": "olla", "que": "poros", "hecho": "poros",
      "rotulos": [{ "texto": "agua", "punto": "pared" }] },
    { "palabra": "¿Junto a qué", "paso": "cierre", "cosas": ["tomate", "olla"] }
  ]
}
```

- **`lugar`**: `es`, `huerto` o `cocina`. La cocina lleva además `pared` (`azulejo`, `blanca`, `terracota`, `verde`, `crema`, `azul`) y
  `mesa` (`piedra`, `madera`, `oscura`): cámbialas de un video a otro. `hora` (`alba`, `dia`, `tarde`, `ocaso`, `noche`) fija la luz; sin
  ella, el día avanza con el video.
- **`cosas`**: `es` (abajo), `x` (de izquierda a derecha; 1 son unos 28 cm; la cámara abarca de −1.5 a 1.5 de cerca), y si hace falta `talla`,
  `color`, `lleno` (0 a 1), `liquido` (un color), `etapa` (una planta que ya creció, 0 a 1), `mustia` y `sobre` (en qué se enreda).
- **`momentos`**: en la `palabra` del guion que lo dispara entra su `paso`. Uno cada 2 a 4 segundos; más de 5.6 s no pasa.
  Todos pueden llevar `clave` (las palabras con brocha), `rotulos`, `hecho`, `camara`, `hora`, `clima` (`sol`, `nublado`, `lluvia`),
  `crecen` (`{"chile": 0.6}`, otras plantas que crecen a la vez), `nombre` (cómo se llama la escena en el Editor) y `sonido`.

| `paso` | Qué se ve | Lleva |
|---|---|---|
| `gancho` | Cae y golpea en el primer segundo. Siempre el primero | `cosa` o `cosas`; con `accion: "chapuzon"`, cae al agua de `en` |
| `muestra` | La cosa, de cerca | `cosa` |
| `entierra` | Se hunde en la tierra y brota | `cosa` |
| `riega` | Lluvia, o la regadera de `con`; el agua baja por la tierra | `cosa`, `con`, `hasta` |
| `crece` | La planta crece hasta `hasta` (0 a 1); el frijol trepa por `con` | `cosa`, `hasta` |
| `corte` | Lo que hay bajo tierra | `cosa`, `que`: `raices`, `humedad`, `abono`; `hasta` (crecen) |
| `adentro` | La cámara entra a lo que no se ve: es lo que hace que el truco se entienda | `cosa`, `que`: `bacterias` (frijol), `poros` (olla de barro), `tallos` (un `ramo`: sube con el agua por sus tubos), `agua` |
| `compara` | Lado a lado y de cerca a `contra`, que le va peor; si no vuelve a salir, se va | `cosa`, `contra`, `que`: `mustia`, `seca`, `crece` |
| `peligro` | Lo que amenaza y, con `frena`, cómo se detiene | `cosa`, `que`: `maleza`, `sol`, `pulgones`, `moscas`; `frena` |
| `pone` | Va a dar sobre o dentro de `en`, o al lado de `junto` | `cosa` |
| `vierte` | Se llena `en`, desde `con` | `en`, `con`, `hasta` |
| `tapa`, `destapa` | Con su tapa, o con `con` (una bolsa, un plato, un trapo) | `cosa` |
| `corta` | El cuchillo lo parte; a un ramo, las puntas | `cosa`, `con` |
| `limpia` | `con` talla hasta que se va la mancha | `cosa`, `con` |
| `calienta`, `derrite` | Hierve; el hielo se hace agua | `cosa`, `hasta` |
| `espera` | Pasan `dias` (1 a 9) por la ventana | `dias`, `cosa` |
| `resultado` | Todo junto: las plantas florean y dan | `cosas` |
| `cierre` | La pregunta o el «guárdalo», y vuelve al principio | `cosas` |

- **`hecho`**: lo llevan `corte`, `adentro`, `compara`, `peligro` y `espera`: el id de `hechos.json` que lo sostiene.
- **`rotulos`**: hasta tres, `{"texto": "raíces", "cosa": "tomate", "punto": "raiz"}`. El nombre se acomoda solo y su hilo sigue a la cosa.
  `punto`: `semilla`, `raiz`, `nodulo`, `suelo`, `hoja` en una planta; `agua`, `pared`, `boca`, `tapa`, `tallos`, `hojas` en lo demás. `desde`:
  segundos después de empezar el paso. Nombra solo lo que nadie reconocería o lo que cuenta: un video lleva de 4 a 8.
- **La cámara** ya cambia sola de tamaño y altura en cada paso. Para que no sea toda igual, mezcla pasos distintos (`adentro`, `corta`,
  `vierte`, `compara`) y dale a cada video su `adentro`: dura de 4 a 7 s. En la cocina, que la `pared` contraste con lo que se enseña
  (algo verde, en `terracota` o `crema`).
- **`camara`**: casi nunca. `zoom` (1 es lo normal; 0.8 aleja), `giro` y `alto` en radianes.
- Arriba van también `portada_momento` (el número del que se ve mejor, para la portada), `"mascota": false` (sin quien acompaña: la hormiga en el huerto, la catarina en la cocina),
  `"musica": false` y `"sin_voz": true`: sin narración, los subtítulos al paso de quien lee y cada momento con sus `segundos`.

## Las cosas

- **Plantas** (huerto): `maiz`, `frijol`, `calabaza`, `tomate`, `chile`, `lechuga`, `zanahoria`, `rabano`, `cebolla`, `cilantro`, `perejil`, `albahaca`,
  `cempasuchil`, `girasol`.
- **Del huerto**: `olla_barro`, `paja`, `composta`, `hojas_secas`, `estaca`. **En los dos**: `maceta`, `regadera`, `piedra`, `vaso`, `frasco`, `botella`.
- **De la cocina**: `sarten`, `olla`, `bol`, `plato`, `trapo`, `esponja`, `mancha`, `cuchillo`, `tabla`, `bolsa`, `hielo`, `refri`, `desague`, `ramo`,
  `ramo_albahaca`, `tomate`, `chile`, `cebolla`, `ajo`, `limon`, `naranja`, `manzana`, `papa`, `platano`, `zanahoria`, `huevo`.

Si falta la que sostiene el truco, díselo al usuario y elige otro truco: no la sustituyas por una parecida.

## hechos.json

```json
{
  "hechos": [{ "id": "poros", "dato": "El barro sin esmalte tiene poros y la tierra seca jala el agua", "fuente": ["arizona"] }],
  "fuentes": { "arizona": { "nombre": "University of Arizona Cooperative Extension", "url": "https://…" } },
  "simplificado": [{ "que": "Las gotas se ven mucho más grandes de lo que son" }]
}
```

Toda cifra del guion y de los rótulos sale de un `dato`. Las fuentes van en `FUENTES.md` y en el texto de la publicación, nunca en pantalla.

## Al terminar

El render va repartido entre los navegadores que quepan en la computadora; sin tarjeta de video, medio minuto de video tarda de 10 a 15.

Mira `revision/hoja.png` y `portada.png`: que cada paso enseñe lo que se dice y que se entienda sin sonido. En el Editor se cambian los
subtítulos, los rótulos, sus tiempos y el sonido; otro paso es otro `momentos.json` y otro `hacer.py`.
