# El aspecto cómic

`"aspecto": "comic"`: la historia dibujada, con fondos, personajes y objetos recortados a distintas distancias, y una cámara
que pasa entre ellos. Tú escribes datos; el movimiento, los pasos de un plano a otro, los efectos y el sonido los pone el
estilo. Solo la corta (hasta 90 s, o `"dura": 29` si piden una más breve), en vertical y en horizontal.

**Quién puede salir** está en la regla de [`SKILL.md`](SKILL.md): personas reales, solo si ya murieron y como personaje de
cómic. En pantalla no va ningún aviso de que son dibujos ni de con qué se hicieron; lo dice `FUENTES.md`.

## Los pasos

1. `nuevo.py`, y `fuentes/investigacion.md` como en SKILL.md. Anota también el hecho que dice en qué año murió cada persona real.
2. `guion.md`, con cinco partes: `## Gancho`, `## Reto`, `## Choque`, `## Vuelta`, `## Final`. Cada frase tiene que poder dibujarse:
   alguien hace algo en un sitio. De 1 a 3 frases por parte y 8 a 14 palabras por plano.
3. `momentos.json` (los planos) y `dibujos.json` (lo que hay que dibujar). Revisa con `hacer.py --revisa` hasta que pase: dice
   todo lo que se vería mal **antes** de pedir un dibujo.
4. Los dibujos, con `dibujos.py --en <carpeta> --pide` (`python -I -B -X utf8 <skill>/scripts/dibujos.py`), **de fondo**: los
   pide a Hermit de uno en uno, cerca de un minuto cada uno. Si el mensaje trae `Imágenes:`, suma `--imagenes chatgpt`,
   `--imagenes gemini` o `--imagenes "<modelo>"`. La primera vez hace solo la hoja de cada personaje y para. Mírala, y con
   `--pide` otra vez van los demás. Si se corta, lanza lo mismo: lo hecho no se repite. Si dice que falta la cuenta, pásaselo
   al usuario y espera. Aquí solo se piden imágenes: ningún clip, que gastan créditos.
5. **Mira cada dibujo** antes de seguir. Se repite, con `dibujos.py --en <carpeta> --otra <nombre> --corrige "<qué salió mal>"` y
   hasta dos veces, el que traiga letras, algo moderno, manos o caras rotas, un personaje distinto al de su hoja, una parte
   cortada que no debía, o un fondo que no sea magenta liso. A la tercera, cambia el plano. Pon en `puntos` dónde quedó la
   cara y lo demás, mirándolo.
6. `hacer.py --en <carpeta> --muda` lo dibuja sin voz, con los tiempos del guion. Mira `revision/hoja.png` y corrige; después,
   la voz y `hacer.py`.

## Un plano

```json
{ "palabra": "Pero su", "hecho": "H1", "plano": "general", "camara": "baja", "fondo": "3-mar-fondo",
  "capas": [
    { "id": "barco", "dibujo": "barco", "es": "nave", "ancho": 0.8, "en": [0.5, 0.5],
      "va": [{ "cuando": "golpe", "tarda": 0.3, "como": "rebota", "gira": 12 }] },
    { "dibujo": "ola-frente", "vive": "multitud" }],
  "clima": ["lluvia"],
  "efectos": [{ "tipo": "salta", "cuando": "golpe", "en": "barco.proa", "que": ["astilla"] }],
  "golpes": [{ "cuando": "golpe", "fuerza": 1.2, "flash": "rojo", "lineas": "tinta" }],
  "letras": [{ "tipo": "onomatopeya", "texto": "¡CRAC!", "cuando": "golpe", "en": [0.5, 0.2] }] }
```

Con `palabra`, `plano`, `fondo` y un personaje en `capas` ya se ve editado. **Todo lo que pasa se ata a una palabra**:
`cuando`, `desde` y `hasta` son una palabra del plano (`"golpe"`, `"golpe+0.2"`), los segundos desde que entra, `"inicio"` o
`"fin"`. Los sitios (`en`) van de 0 a 1 del cuadro, o son el punto de una capa: `"barco.proa"`.

| Clave | Qué lleva |
|---|---|
| `plano` | `detalle`, `primer` (la cara), `medio`, `entero`, `general`: de ahí salen el sitio y el tamaño del personaje |
| `camara` | `acerca`, `aleja`, `derecha`, `izquierda`, `sube`, `baja`, `orbita`, `cae`, `quieta`. Sin ella, una distinta de la de antes. `{"idea", "fuerza", "va": [{"cuando", "tarda", "mira": "barco.proa", "acerca": 1.6}]}` para ir a algo |
| `capas` | Lo que va delante del fondo (abajo) |
| `clima` | `lluvia`, `nieve`, `hojas`, `papeles`, `monedas`, `telas`, `brasas`, `ceniza`, `motas`, `niebla`, `aves`, `haces`, `halo`, y `{"tipo": "nubes", "con": "<dibujo>"}` |
| `efectos` | `bocanadas` (humo o vapor de un punto, con `desde`, `hasta`, `hacia`), `salta` (cosas que vuelan: `que`), `polvareda`, `chispazo`, `velocidad` |
| `golpes` | El impacto: tiembla la cámara, con `fuerza`, `flash` (`rojo`, `ambar`, `crema`, `azul`), `lineas` y su sonido |
| `letras` | `onomatopeya`, `fecha` (`arriba`, `texto`), `reloj` (`minutos`), `cuenta` (`de`, `a`, que puede llevar un decimal, `unidad`, `llega`; corre 0.4 s y se planta en su palabra), `rotulo` (con `sigue`, cuelga de algo), `frase` (renglones, palabra por palabra lo que se dice) y `aro` (rodea algo) |
| `animo` | El color del plano o de un tramo: `silueta`, `frio`, `noche`, `recuerdo`, `alarma`, `calor`, `veneno` |
| `vinetas` | `{"cuando", "abre", "cuadros": [{"mira", "acerca", "sin", "abre": true}]}`: la página se parte en 2 o 3 y una se abre |
| `entra` | Cómo llega el plano: `corte`, `barrido`, `nube`, `tapa` (un dibujo que tapa el lente: `con`), `rompe`, `puntos`, `pagina`. Que nazca de la acción: el humo de uno tapa y abre el otro |
| `silencio` | `{"desde", "hasta"}`: la música se calla antes de un golpe |
| `horizontal`, `vertical` | Lo que cambia en ese formato: `"horizontal": {"capas": […]}` |

**Una capa:** `dibujo` (`"barco"`, o una pieza suya: `"barco#helice"`), `es` (`personaje`, `objeto`, `nave`, `gente`, `frente`), `en` y
`ancla` (qué punto del dibujo cae ahí), `alto` o `ancho`, `gira` en grados, `lejos` (14 es el fondo; 5, el personaje; 3, pegado
al lente), `voltea`, y:

- `vive`, lo que hace siempre: `respira`, `flota`, `cuelga`, `camina`, `cabalga`, `vibra`, `tiembla`, `mece`, `ondea`, `multitud`, `helice`, `quieto`.
- `reacciona`, lo que hace en una palabra: `tiron`, `salto`, `encoge`, `sacude`, `tose`, `asiente`.
- `articula`, una parte que gira sobre un punto: `{"punto": "hombro", "hacia": [0, -1], "gira": 9, "ritmo": 6}`. Con el punto
  `cuello`, la cabeza se mueve sola.
- `va`, de un sitio, tamaño o giro a otro; `corre`, avanza siempre; `rodea`, da la vuelta a algo; `sobre`, va pegada a otra.

Arriba del archivo, `"musica"`: `alegre`, `tension`, `nostalgia` o `aventura`. La banda y los efectos se hacen aquí; con
`public/musica.mp3`, suena esa. `"portada_plano"`, el número del plano de la portada de respaldo.

## dibujos.json

```json
{ "epoca": "1916", "lugar": "Punta Arenas, Chile",
  "personajes": {
    "pardo": { "es": "A sturdy navy pilot in his thirties, square jaw, thick black moustache, peaked cap whose visor hides his eyes, navy double-breasted coat",
               "murio": 1935, "hecho": "H8", "referencia": "pardo", "nombre": "Luis Pardo" },
    "vecina": { "es": "…", "inventado": true, "referencia": "3-vecina" } },
  "dibujos": {
    "3-mar-fondo": { "que": "Open stormy ocean, long teal waves with cream foam, low clouds" },
    "pardo": { "que": "The pilot from the front, from the knees up, both hands on a wooden ship's wheel", "personajes": ["pardo"],
               "puntos": { "cara": [0.5, 0.25], "cuello": [0.5, 0.34] } },
    "barco": { "que": "Complete side view of a small steam tug sailing to the right", "formato": "16:9", "nombre": "Barco Yelcho", "puntos": { "proa": [0.9, 0.6] } } } }
```

- `es` y `que`, en inglés, y solo lo que se ve. La época, el lugar, el trazo, «sin letras» y el magenta los suma el script. El
  nombre de la persona no va en el pedido.
- `nombre`, en los personajes y en los dibujos: cómo los lee el usuario en Hermit, en su idioma y en 40 letras o menos. Ponlo siempre;
  `--revisa` dice a cuáles les falta. Nunca viaja en el pedido.
- **El mismo personaje en todos los planos:** su ficha se escribe una vez, y el dibujo de `referencia` se manda con los demás. Ponle
  ropa y colores que se reconozcan de espaldas, y mejor si algo le cubre los ojos.
- Un nombre con `fondo` llena el cuadro; los demás se recortan. Lo que va abajo y pegado al lente se llama `…-frente`.
- Lo que se mueve suelto (una hélice, el que va en la canasta) es una pieza: `"piezas": {"helice": {"borde": [[x, y], …]}}`.
- **Un acercamiento es su propio dibujo.** No agrandes al hombre pequeño de un plano general: pide su cara, su mano o la proa,
  con `"cerca": "<el dibujo entero>"`, que va de referencia, y en `que`, el gesto. `--revisa` para el personaje que se agranda
  más de 2.6 veces en un `primer` o un `detalle`, y cualquier cosa a más de 4.
- Uno del usuario va en `fuentes/dibujos/<nombre>.png` con `"suyo": true`; con transparencia, entra tal cual.
- De 2 a 3 por plano. El barco, las olas o la calle sirven en varios: un video de 60 s son unos 30.

## Lo que para `--revisa`

La misma cámara o el mismo paso dos veces seguidas; tres planos del mismo tamaño; el mismo sitio visto igual; el personaje
pequeño; un dibujo agrandado de más; una letra, los subtítulos, otra capa o algo que vuela sobre una cara o casi todo el cuadro; 2.6 s sin que pase nada; y los datos de
pantalla que no estén en la investigación. `"acepta": ["blando"]` (o `"lento"`, `"chico"`) en un plano es para cuando el usuario
lo pidió así, no para saltarse el aviso.

## En el Editor

Cada letra y cada línea de subtítulos es una capa, con su texto y su tramo, y cada dibujo es una fila: el usuario pone el suyo y cambia en
todos los planos donde sale (uno recortado, mejor en PNG con transparencia). Lo suyo manda: si un dibujo ya lo cambió él, no lo
repitas. Si repites el que él había cambiado, `hacer.py` avisa de que el suyo ya no va; díselo.
