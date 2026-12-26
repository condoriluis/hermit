---
name: video-top
description: Hace un video de top o ranking (Top 3 a 10 de lugares, cosas, animales, récords o datos asombrosos), vertical (TikTok, Reels, Shorts) u horizontal con un capítulo por puesto (YouTube). Cada puesto es una historia pequeña con su propia gráfica (tamaño a escala, cifra, mapa, antes y después, cómo funciona, un detalle que se abre) y se cuenta con una de cinco estructuras. Dice con qué se mide y de dónde sale. Úsala cuando pidan un top, un ranking, «los más…», curiosidades o datos que no sabías.
---

# Top curiosidades

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Antes de empezar lee su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md), [`VOZ.md`](../video-base/VOZ.md), [`MATERIAL.md`](../video-base/MATERIAL.md) y [`PORTADA.md`](../video-base/PORTADA.md); si vas a generar una imagen, [`FLOW.md`](../video-base/FLOW.md).

Cuando te pidan un cambio en un video ya hecho, lee antes [`CONVERSAR.md`](../video-base/CONVERSAR.md). Si su `top.json` lleva `escenas`, es de
antes: cámbialo como está ([abajo](#los-tops-de-antes)).

## La esencia

- **Un puesto es una historia, no una barra.** Cada uno tiene su pregunta y se enseña a su manera: el más alto, al lado de una
  persona; el más escondido, en el globo; el más raro, por dentro. Si lo que pide el usuario es comparar una tabla de números a lo
  largo del tiempo, eso es «Datos animados».
- **Se sabe con qué se mide.** Antes del primer puesto, el video dice qué se mide y quién lo midió. Si no hay una medida, dice que es
  una selección, y ningún título promete «el más».
- **La estructura sale del tema.** No todo es una cuenta regresiva ([abajo](#la-estructura)).
- **Cada puesto dura lo que merece:** el que más tiene que contar, más; el 1 nunca es el más corto. `--revisa` lo avisa; si el usuario los pidió parejos, déjalos.

El tiempo:

- **Corta** (vertical, lo normal): de 65 a 90 s, unas 200–230 palabras. Si piden `Duración: 60 s`, pon `"dura": 60`: con 4 o 5 puestos, cada uno dura entre 10 y 18 segundos en formato vertical (total ~60 s).
- **Con `Duración: 65 a 90 s`** (para monetizar, [`DURACION.md`](../video-base/DURACION.md)), `"monetizar": true`: 200–230 palabras, con el gancho en 0–4 s, los puestos en 4–75 s y el remate en 75–80 s, contados sobre unos 80 s. Lo que crece es lo que se cuenta, no las pausas:
  - **Top 5** (lo normal): de 12 a 14 s por puesto y 16 a 18 s el número 1, de media; reparte según lo que haya que contar.
  - **Top 3**: de 20 a 24 s por puesto, con 3 o 4 momentos cada uno.
  - **Top 10**: de 6 a 7 s por puesto: su tarjeta y una gráfica.
- **Larga** (horizontal, lo normal): de 8 a 12 minutos, un capítulo por puesto de 35 s a 3 minutos. Con otra `Duración:`, `"dura": <segundos>`.
- **Material visual:** un momento dura de 1.2 a 7 s en la corta y de 1.8 a 10 s en la larga, y no va dos veces seguidas el mismo tratamiento.

## Lo que el usuario pidió y no se negocia

- **Datos comprobables.** Cada dato sale de un hecho de `fuentes/investigacion.md`, con su fuente; lo que gana (el 1, o cada categoría)
  lleva dos fuentes distintas. Un script lo compara con el guion y con lo que se lee en pantalla. En el guion las cifras van con números
  («96 metros», no «noventa y seis»): escritas con letras, el script no las ve.
- **Personas vivas:** solo lo publicado y probado; una acusación se cuenta como acusación (`Estado: acusación`).
- **Derechos:** el material entra con su licencia en `FUENTES.md` (referencias `mixkit:`, `archive:`, `commons:`, `nasa:` o una URL de video; los
  bancos los busca `video-documental/scripts/buscar.py`). Nada de personas reales hechas con IA. Una imagen que no es de lo que se cuenta lleva
  `"ilustra": true`, y el video lo dice («Imagen ilustrativa»).
- El proyecto va en `<nombre>` (la ruta completa de la línea `Carpeta:` del mensaje, tal cual). Sin ella, `top-<tema>`.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical.

- **`Formato: vertical`** (1080×1920): las letras y las gráficas quedan por encima de los subtítulos y fuera de lo que tapan los botones de
  TikTok y Reels. `portada.png` es su primer cuadro.
- **`Formato: horizontal`** (1920×1080, YouTube): cada pieza tiene su propio sitio, con la frase a un lado y la gráfica al otro. `portada.png` es la
  miniatura (1280×720) y no va dentro del video. La larga deja `capitulos.txt` para la descripción.

## Pasos

0. **Proyecto.** `python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--vertical]` (el `--vertical` sale de la línea `Formato:`).
1. **Investigación.** Con la línea `Serie:`, el tema es el de su archivo ([`SERIES.md`](../video-base/SERIES.md)). Busca primero **la medida**: qué se
   mide y qué fuente mide a todos igual. Luego, de cada puesto, lo que lo hace distinto. Todo en `fuentes/investigacion.md`:

       ## H3 · Torre Norte
       - Dato: La Torre Norte mide 324 metros y se abrió en 1931.
       - Fuente: Registro de Alturas, 14 mar 2023 — https://…
       - Fuente: El Diario, 2 may 2021 — https://…

       ## Imágenes
       - Imagen: fuentes/imagenes/torre.jpg — Archivo Nacional, dominio público, https://…

   Las imágenes que ya están en el proyecto van todas ahí; las de un banco traen su licencia solas.
2. **Guion.** En `guion.md`: el gancho (0–4 s), con qué se mide, los puestos y el remate, una pregunta. De cada puesto, su dato, su porqué y una
   consecuencia.
3. **Montaje.** `top.json` ([abajo](#el-montaje)).
4. **Comprobar.** `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta> --revisa`: en un segundo dice todo lo que falla, sin red ni voz. Los
   avisos no paran; el de «se parece al de al lado» pide otro `aspecto` u otro orden.
5. **Voz.** Con `generar_voz` si el mensaje indica una voz, o la automática si no hay línea `Voz:`, en `fuentes/voz/`. Con `Voz: la manda el usuario`, dale el
   guion y espera su audio.
6. **Video.** El mismo comando sin `--revisa`, de fondo. Transcribe la voz, baja el material, mezcla el sonido a −14 LUFS (la música, si la hay, en
   `public/musica.mp3`), escribe `src/edicion.json`, dibuja por partes, hace la portada con los datos del top y comprueba el archivo. Queda en
   `out/top-<nombre>.mp4`.
7. **Mirar.** `revision/hoja.png` y `portada.png`: que nada tape a nada, que cada foto sea de lo que se cuenta y que el detalle de la lupa sea el que dice la
   frase. Para otra portada, pon tu `portada.png` y borra `portada.json`: esa ya no se rehace.
8. **Retoques en el Editor.** Todas las letras y los subtítulos se editan (palabras y tramo), y las fotos y los clips se cambian por otros, menos la foto de un
   `detalle`: su lupa apunta a un sitio de esa foto. «Renderizar» (`scripts/final.py`) lo dibuja otra vez.

## El montaje

```json
{
  "formato": "vertical",
  "titulo": "Los 5 faros más altos de la costa",
  "portada_titulo": "Faros más altos",
  "aspecto": { "mundo": "lamina", "color": "menta" },
  "estructura": "cuenta",
  "criterio": { "mide": "altura en metros", "unidad": "m", "orden": "mayor", "hecho": "H1", "texto": "Del suelo a la luz" },
  "puestos": [
    { "puesto": 1, "nombre": "Faro Vela Alta", "valor": 96, "hecho": "H7", "foto": "fuentes/imagenes/vela-alta.jpg" }
  ],
  "momentos": [
    { "palabra": "Estos son", "titulo": "Los 5 faros más altos" },
    { "palabra": "Los ordenamos por", "criterio": true },
    { "palabra": "Número 5", "puesto": 5 },
    { "palabra": "De cada 10", "hecho": "H4", "cifra": { "valor": "7 de cada 10", "que": "noches tienen niebla", "partes": [7, 10], "forma": "nube" } }
  ]
}
```

- `version`: `"corta"` o `"larga"`; sin ella, la vertical es corta y la horizontal, larga. `corrige`: `{"lo que se oyó": "como se escribe"}`.
- `portada_titulo`: hasta 5 palabras. Si no empieza con artículo, la portada pone encima cuántos son: «5 / Faros más altos».
- **`criterio`**: `mide` (con esas palabras lo dice la voz), `unidad`, `orden` (`mayor`: el 1 es el que más mide; `menor`) y `hecho`. Por año, `"fecha": true` y sin `unidad`
  (`"orden": "menor"`: el 1 es el más antiguo); por votos, `"unidad": "votos"`; si la fuente los da empatados, `"empates": true`. Sin una medida:
  `{"seleccion": true, "texto": "Los que más nos sorprendieron"}`, y la voz dice que es una selección. Ahí el título no promete «el más» nada.
- **`puestos`**, de 3 a 10: `puesto`, `nombre` (hasta 28 letras), `valor` (un número; `muestra` si se escribe de otra manera), `hecho`, y `foto` o `forma`.
- **`momentos`**: cada uno entra en su `palabra` del guion (de una a tres seguidas; `vez` si se repite), con su `hecho` y **un** tratamiento.
  Dentro del momento, cada cosa de la gráfica entra cuando la voz la nombra: escribe en `nombre` las palabras que dice el guion, y las cifras con números.

### La estructura

| `estructura`  | Cuándo                                            | Cómo va                                                                                              |
| ------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `cuenta`      | Una medida clara y un 1 que sorprende             | Los `puesto`, del último al 1                                                                         |
| `eliminacion` | Todos son conocidos y el gusto es ver cuál cae    | Un `"tablero": true` con todos antes del primero; cada `puesto` tacha al suyo                          |
| `duelos`      | Pocos (3 a 5) y parejos                           | `"duelo": [4, 3]`, lo de los dos (cada momento con su `"de": 4`) y `"gana": 3`; el que gana sigue contra el siguiente |
| `categorias`  | No se miden con lo mismo: el más alto, el más viejo | Cada puesto lleva `"categoria": {"nombre", "mide", "unidad"}`; `criterio` lleva solo `texto`             |
| `oculto`      | El 1 da para un misterio                          | Una `"pista": "…"` abre el video y otra va antes del 1. Ni la voz ni la pantalla lo nombran hasta su `puesto` |

El `titulo` abre (enseña lo que viene, con el 1 tapado) y `cierre` es la pregunta del final.

### Cómo se cuenta un puesto

Cada puesto lleva **una gráfica propia o más** (las seis primeras), y el de al lado no se cuenta con la misma receta. La corta usa 4 tratamientos distintos o más; la
larga, 6.

| Tratamiento   | Qué se ve                                                  | Lleva                                                                                                                          |
| ------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `escala`      | Su tamaño junto a algo que cualquiera ha visto, a escala   | `que`, `unidad`, `eje` (`alto`, `largo`, `area`), `cosas`: 2 o 3 `{"nombre", "mide", "forma"}`, una con `"conocida": true`          |
| `cifra`       | Un número con su gráfica                                    | `valor`, `que` y una: `partes` [3, 10], `cuantas` 12, `veces` 8 (contra uno) o `serie` [["1990", 124], …]; `forma` si se cuentan cosas |
| `mapa`        | El globo gira hasta el lugar                                | `nombre`, `lon`, `lat`, `que`; el país sale solo (`pais` si va otro)                                                            |
| `antes_ahora` | Dos fotos de lo mismo con una cortina                       | `antes` y `ahora`, cada uno `{"foto", "rotulo"}`; `que`                                                                          |
| `dibujo`      | Cómo funciona o cómo es por dentro                          | `que` y uno: `pasos` (2 a 4 `{"nombre", "forma"}`, `ciclo`), `capas` (`{"nombre", "hasta"}`, con `unidad` y `baja`) o `partes` (`{"nombre", "punto": [x, y]}` sobre una `forma` o tus `trazos`) |
| `detalle`     | Una lupa se abre sobre la foto                              | `foto`, `foco` [x, y, radio] de 0 a 1, `que`. Abre la foto y mide dónde está                                                     |
| `foto`, `clip` | El material con lo que dice; acompaña, no cuenta como gráfica | `dato`; el clip, `desde` y `velocidad`; `foco` [x, y] en la foto                                                                  |

En una `escala`, las medidas de las dos cosas están en un hecho, también la de la conocida. Las `forma` son persona, auto, bus, casa, edificio, torre, arbol, conifera, montana,
volcan, piramide, ballena, pez, elefante, avion, barco, cohete, puente, cancha, moneda, pelota, huevo, botella, gota, llama, rayo, sol, nube, ola, hoja, engrane, planeta, iman, lupa,
reloj, ojo, corazon, roca, disco, lampara, lente, acantilado y caja. Otra silueta la dibujas tú: `"trazo"` (el `d` de un `<path>`) y su `"caja"` [ancho, alto], que llena de borde a borde.

### El aspecto

El `mundo` cambia la letra, el suelo, el marco, dónde cae el número y cómo se pasa de un momento a otro. El `color` vale en cualquiera.

| `mundo`   | Cómo es                                             | Le va a                       |
| --------- | --------------------------------------------------- | ----------------------------- |
| `cartel`  | Letras de afiche y una cuchilla de color que corta  | Récords, lo extremo           |
| `lamina`  | Una lámina de libro, clara, con su marco             | Naturaleza, historia          |
| `plano`   | Un plano técnico, con contornos y un escáner         | Obras, máquinas, ingeniería    |
| `arcade`  | Píxeles, a saltos                                    | Juegos, tecnología, humor      |
| `revista` | Aire, letra fina y una página que pasa               | Lugares, comida, arte          |

`color`: `limon`, `coral`, `menta`, `cielo`, `selva`, `uva`. Mira los tops de al lado y elige otro; si el usuario lo pidió igual, `"aspecto_fijo": true`.

## Los tops de antes

Un `top.json` con `escenas` (cada una con `palabra`, `titular`, `numero` y `material`) se abre, se edita y se dibuja como siempre, con el mismo comando. No lo pases al formato nuevo si
no te lo piden. Si te lo piden, escribe `criterio`, `puestos` y `momentos` en lugar de `escenas`, con sus hechos: `hacer.py` pone la plantilla de ahora y guarda la del proyecto en `work/`.

## Lo que queda

El video en `out/`, `portada.png`, `capitulos.txt` (la larga), `FUENTES.md`, `revision/` (la hoja, los tiempos y la transcripción), `fuentes/`, `public/` y `src/edicion.json`: con eso lo abre el
Editor. `hacer.py` borra lo intermedio. Lo de un solo uso va a `$TEMP`, no al proyecto.
