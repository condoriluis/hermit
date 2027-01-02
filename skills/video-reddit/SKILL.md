---
name: video-reddit
description: Hace una Historia narrada, un cuento animado con voz, en dos versiones, corta (65 a 90 segundos) y larga (8 a 12 minutos, con capítulos), vertical u horizontal. Los mismos personajes y los mismos lugares de principio a fin; la gente anda, se sienta, llama y se encuentra, la cámara va a donde mira la historia, y los efectos, el ambiente y la música se hacen para cada una. Sirve para una historia del usuario, una de ficción o un hilo real que él pase. Úsala cuando pidan contar una historia, una confesión, un dilema, un relato narrado o un video de un hilo de internet.
---

# Historia narrada

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Lee su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md), [`VOZ.md`](../video-base/VOZ.md),
[`MATERIAL.md`](../video-base/MATERIAL.md), [`PORTADA.md`](../video-base/PORTADA.md) y [`FLOW.md`](../video-base/FLOW.md)
(con qué se genera una imagen: la línea `Imágenes:`) antes de empezar. Al usuario nómbrale el
estilo «Historia narrada»; `video-reddit` es solo el nombre de la carpeta.

Cuando te pidan un cambio en un video ya hecho, lee antes [`CONVERSAR.md`](../video-base/CONVERSAR.md).

## La esencia

Alguien cuenta algo que le pasó y uno necesita saber cómo acaba.

- **El guion:** un dilema en la primera frase, giros que obligan a entender lo anterior de otro modo, y un final.
- **Un solo mundo:** defines a tus personajes una vez y son los mismos en todo el video. Los lugares también vuelven.
- **Se ve lo que se dice en ese segundo**, y quien está en escena hace algo: llega, se sienta, contesta, se va.
- **Se reconoce** por eso: un cuento ilustrado, de lugares con fondo y luz propia, con un reparto de ropa y colores fijos que mira,
  parpadea y reacciona. No son monigotes, ni diagramas, ni archivo con datos: aquí todo pasa en escena.
- **La cámara va a donde mira la historia:** cada `mira` y cada `plano` tienen un porqué.

## Lo que no se negocia

- **De dónde sale la historia se dice** en `fuentes/historia.md` y en `origen`: `usuario` (le pasó o te la dio),
  `hilo` (un hilo real que te pasó) o `ficcion`. No busques hilos por tu cuenta.
- **La ficción se dice en la descripción.** Con `origen` `ficcion`, `descripcion.txt` sale con «Historia de ficción»: déjala
  al publicar. En el video no va ningún aviso. No uses nombres de personas reales, ni pongas en su boca algo que no dijeron, ni
  pruebas inventadas que parezcan de verdad (un documento, una noticia, una captura con marca).
- **La tarjeta de una publicación** solo sale con un hilo real y sus datos de verdad.
- **El hilo se cuenta, no se lee.** Con tus palabras y desde quien narra: `--revisa` rechaza doce palabras seguidas iguales.
- **Ninguna persona real generada con IA.** Van dibujadas, o en material con licencia donde no se les reconozca.
  Cambia los nombres y lo que permita reconocer a alguien.
- **Todo material con su fuente:** bancos con licencia, lo del usuario (`"origen": "usuario"`) o una ilustración que
  generaste (`"origen": "ia"`). `hacer.py` lo anota en `FUENTES.md`.
- El proyecto va en la ruta completa de la línea `Carpeta:` del mensaje. Sin ella, `reddit-<tema>`.

## El guion

- **Primera frase: el dilema**, ya empezado. «Mi abuela servía dos platos cada noche. Y en esa casa vivía ella sola.» Nada de
  saludos ni de «hoy te cuento».
- **Escribe lo que se puede ver:** alguien que entra, una hora, un objeto, lo que alguien escribió.
- **El final** cierra: qué pasó y qué queda. La última imagen se mira unos segundos, con tu `cierre` si lo pones.
- Frases cortas, para oírse, a unas 2,7 palabras por segundo.

### Corta y larga

`version` es `corta` o `larga`; sin ella, corta. Si el mensaje trae `Duración:`, esa manda
([`DURACION.md`](../video-base/DURACION.md)): para otra medida, `"dura"` en segundos.

- **Corta, de 65 a 90 s:** de 176 a 243 palabras, uno o dos giros, tres lugares o más y cinco tratamientos distintos o más.
  **Con `Duración: 65 a 90 s`** (para monetizar), de 200 a 230 palabras y `"monetizar": true`: `--revisa` avisa si el
  guion no da para eso, y `hacer.py` para si la voz o el video terminado no duran de 65 a 90 s.
- **Larga, de 8 a 12 min:** de 1.296 a 1.944 palabras. No es la corta estirada: es una historia con más vueltas.
  - Un arranque de 15 a 100 s que ya deja la pregunta abierta, y de 4 a 8 capítulos de 45 a 130 s (`trato` `capitulo`).
  - De dos a cuatro giros, uno por capítulo como mucho y el último pasado el 60 %. Cada capítulo cambia lo que se sabe o lo que está en juego, y acaba en algo que
    pide el siguiente: una mentira que crece, una pista, una decisión, un viaje, un encuentro.
  - Siete lugares o más y siete tratamientos distintos o más; ningún lugar se lleva más de la mitad del video.
  - Lo que se planta al principio vuelve al final: un objeto, una hora, una frase.
  - `capitulos.txt` sale solo, con sus minutos, y va también en `descripcion.txt`.

## `escenas.json`

```json
{
  "mundo": { "personajes": {
    "Abuela": { "pelo": "recogido", "color_pelo": "canoso", "prenda": "vestido", "color": "turquesa", "talla": "mayor", "lentes": true },
    "Tomás": { "pelo": "rizado", "color_pelo": "castano", "prenda": "camisa", "color": "rojo", "piel": "media", "talla": "nino" }
  } },
  "formato": "vertical", "version": "corta", "origen": "ficcion", "tono": "hogar",
  "portada_titulo": "El plato de más", "gancho": "Cada noche servía un plato de más", "cierre": "Hay ayudas que se dan a oscuras",
  "escenas": [
    { "palabra": "Mi abuela servía", "trato": "persona", "en": "comedor", "luz": "noche", "sobre": ["plato"],
      "quien": [{ "es": "Abuela", "donde": "centro", "lleva": "plato", "hace": "lleva", "entra": "izquierda" }] },
    { "palabra": "A las once", "trato": "cifra", "cifra": "23:15", "forma": "reloj" },
    { "palabra": "Entró un niño", "trato": "giro", "en": "cocina", "frase": "No era un fantasma. Era un niño", "mira": "Tomás",
      "quien": [{ "es": "Tomás", "donde": "centro", "entra": "derecha" }] },
    { "palabra": "Se sentó", "trato": "persona", "quien": [{ "es": "Tomás", "donde": "mesa", "hace": "come" }],
      "planos": [{ "palabra": "comió despacio", "mira": "mesa", "plano": "cerca" }] }
  ]
}
```

- **`gancho`** es el título que se lee sobre la primera imagen (sin él, `portada_titulo`) y **`cierre`**, la frase de la última.
- Cada personaje lleva `prenda` y `color`, que es por lo que se le reconoce, y si quieres `pelo`, `color_pelo`, `pantalon`, `piel`,
  `talla`, `lentes` y `barba`. Uno de joven es otro personaje con la misma ropa. `--revisa` dice las opciones de cada uno.
- Cada escena entra en su `palabra` (de una a tres seguidas del guion, en orden; con `vez` si se repite) y dura hasta la siguiente.
- **Lo que no digas, sigue como estaba:** el lugar, la luz, quién está y qué hace. Las escenas seguidas en el mismo sitio son un
  solo plano que continúa: quien estaba se levanta y anda hasta su nuevo sitio.

| `trato` | Para qué | Lleva |
|---|---|---|
| `lugar` | Dónde pasa, o algo que hay ahí | `en`, `luz`, `mira` |
| `persona` | Alguien que hace algo | `quien` |
| `objeto` | Lo que importa, de cerca | `dibujo`, en la mesa o en las `manos` de un personaje |
| `mensaje` | Lo que se escribieron | `con` y de 1 a 6 `mensajes` (`de` `yo` u `otro`, `texto` y su `palabra`); con `"papel": true`, una nota |
| `llamada` | Dos sitios a la vez | `quien`: los dos que hablan, cada uno con su `en` |
| `cifra` | Una fecha, hora (la da un reloj de esa pared), suma o cantidad | `cifra`, `arriba`, `pie` y `forma` (`calendario`, `reloj`, `recibo`, `numero`) |
| `giro` | Lo que lo cambia todo | `frase` (hasta 60 letras) y a quién `mira` |
| `recuerdo` | Lo que pasó antes | como `persona` o `lugar`, con la luz de un recuerdo |
| `paso` | El mismo sitio, más tarde | `a`: la luz a la que se llega. Dura 2,2 s o más |
| `capitulo` | Abre un capítulo de la larga | `titulo`, sobre su primer lugar |

- **Los lugares (`en`)**: `salon`, `recibidor`, `calle`, `comedor`, `camino`, `cocina`, `dormitorio`, `oficina`, `deposito`,
  `estacion`, `tren`, `cafe`, `hospital`, `escalera`, `playa`, `azotea` y `coche`, a la **`luz`** de `alba`, `dia`, `tarde` o `noche`.
  Por la ventana se ve la ciudad; si la historia pasa en la costa, `"vistas": { "cafe": "mar" }` en `mundo`, junto a `personajes`.
- **En `quien`**: `donde` (un sitio de ese lugar) o `junto` (al lado de otro, para un abrazo o una mano en el hombro), `hace`
  (`pie`, `sentado`, `abatido`, `telefono`, `mira_abajo`, `mira_arriba`, `lleva`, `tiende`, `toca`, `abraza`, `saluda`, `piensa`,
  `agachado`, `escribe`, `come`, `lee`, `espaldas`…), `lleva` (`maleta`, `telefono`, `taza`, `plato`, `papel`, `paraguas`…), `mira` y
  `entra` (`izquierda` o `derecha`). Quien deja de estar en la lista se va andando.
- **La cara** (`cara` en `quien`): `sereno`, `alegria`, `pena`, `sorpresa`, `miedo`, `enfado`, `duda` o `ternura`; sin ella, la de su
  postura. Con `"plano": "rostro"` se ve de cerca: dos veces o más en la corta y tres en la larga, cuando alguien calla, descubre o decide.
- **La cámara**: `mira` (un personaje o algo del lugar), `plano` (`general`, `medio`, `cerca`, `detalle`, `rostro`), `como` (`viaje` o `corte`)
  y `planos`, los cambios dentro de una escena, cada uno en su `palabra`. Si nada cambia en unos cinco segundos, el director
  busca otro encuadre al empezar una frase; es mejor que lo digas tú.
- **`desde`** pone algo entre la cámara y la escena: `detras` (una estantería o el marco de una puerta) o quien está en escena, y se ve
  por encima de su hombro lo que él `mira`. A un sitio al que se vuelve cuatro veces o más se le mira cada vez de un lado, con otra
  luz; aun así, dale en cada visita su encuadre: `desde`, un `rostro`, las `manos`.
- **Lo que pasa**: `sobre` (cosas en la mesa, o en el suelo donde no la hay), `puerta` (`abre`, `cierra`), `luces` (`apaga`,
  `enciende`), `tren` (`llega`, `sale`; quien baja va con `donde` `vagon`), `hora` (la del reloj del lugar), `tiempo` (`lluvia`), `rotulo` y `suena` (`telefono`, `puerta`, `timbre`,
  `trueno`, `tren`, `golpe`, `pasos`).
- **Los objetos (`dibujo`, `sobre`)**: `carta`, `llave`, `anillo`, `maleta`, `telefono`, `caja`, `foto`, `reloj`, `taza`, `plato`,
  `cuaderno`, `dinero`, `flor`, `radio`, `casete`, `boleto`, `camara`, `telefono_fijo`, `vela` y `zapatos`.
- **`material`** (de 1 a 4 fotos o clips, `{"foto": "…"}` o `{"clip": "…", "desde": 1.5}`, con `foco` `[x, y]`) puede ocupar el sitio
  del dibujo en `lugar`, `persona` y `objeto`. Úsalo cuando el usuario trae lo suyo: mezclado sin motivo, rompe el mundo.
- **Nunca dos pantallas para leer seguidas** (`mensaje`, `cifra`, `giro`, `capitulo`): `--revisa` no lo deja pasar.

### Que dos historias no se parezcan

- **`tono`**, según lo que se cuenta: `noche` (secretos, insomnio, lo que da miedo decir), `hogar` (familia, recuerdos),
  `frio` (trabajo, traición, trámites), `papel` (algo de hace años, cartas) o `calle` (rabia, humor, ciudad). Cambia los
  colores, la letra, el teléfono, los sonidos que subrayan y la música, que además sale distinta para cada título.
- **Cómo abre** lo dice tu primera escena: alguien que hace algo, un lugar, un objeto, una hora, un mensaje o una llamada. Elige la
  de su momento más fuerte.
- `--revisa` avisa si un video vecino abre igual con el mismo tono, si repite el orden de los tratamientos, si el guion empieza con
  las mismas palabras, o si el tono es de otro reciente. Si el usuario lo pidió así o es una serie, `"aspecto_fijo": true`.

## El sonido

Lo hace el estilo: los pasos, las puertas, el papel o el tren suenan donde se ven; cada lugar tiene su ambiente; y la música
sube con la historia, calla antes de cada giro y acaba con ella. La del usuario, si hay, va en `public/musica.mp3` y ocupa
su lugar. Sin música, `"musica": false`.

## Un hilo real

Solo si el usuario te lo pasa. `origen` es `hilo`; su texto va en `fuentes/tema/post.md` y los datos de la tarjeta en
`post.json`, tal como están en el hilo: `subreddit`, `autor`, `tiempo`, `titulo`, `votos`, `comentarios` y `enlace`
(opcionales: `tema` `"claro"` y `verificado`). La tarjeta sale los primeros 3 segundos sobre la primera escena, un lugar o una
persona. Si falta un dato, pregúntalo o cuenta la historia sin la tarjeta.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Ponlo en `formato`. Lo común a todos
los estilos está en [`FORMATO.md`](../video-base/FORMATO.md). Las dos versiones salen en los dos formatos.

- **`Formato: vertical`** (1080×1920): los títulos arriba y la acción debajo, dentro de lo que las aplicaciones no tapan;
  subtítulos de tres palabras. La portada va de primer fotograma.
- **`Formato: horizontal`** (1920×1080): otra composición, no un recorte. Los títulos a la izquierda y la acción a la derecha, el
  teléfono al lado de quien lo lee y subtítulos de siete palabras. `portada.png` es la miniatura (1280×720), fuera del video.

## Pasos

1. **Crear el proyecto:** `python -I -B -X utf8 <skill>/scripts/nuevo.py <carpeta> [--vertical | --horizontal] [--larga]`
2. **Historia y guion:** con la línea `Serie:`, la historia es la que pida ([`SERIES.md`](../video-base/SERIES.md)).
   `fuentes/historia.md` (de dónde sale y sus hechos) y `guion.md` (los títulos y las líneas en negrita no se narran).
3. **Escenas:** `escenas.json`, y se comprueba con
   `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta del proyecto> --revisa`: un segundo, sin red ni voz. Dice de
   una vez lo que falta, con las opciones que hay. Arréglalo antes de gastar voz.
4. **Voz:** en `fuentes/voz/`, con `generar_voz` (`VOZ.md`).
5. **Montaje:** el mismo comando sin `--revisa` (`--formato` manda sobre el del archivo), de fondo: la larga tarda. Pone cada
   escena en su palabra según la voz, hace el sonido y lo masteriza a −14 LUFS, renderiza `out/reddit-<nombre>.mp4` por partes de un
   minuto (si se corta, sigue donde iba), pone la portada (la de `portada.png` si la dejaste; si no, la del estilo) y lo
   comprueba. Deja `descripcion.txt` listo para pegar y, en la larga, `capitulos.txt`.
6. **Revisión:** mira `revision/hoja.png` entera. Se ve lo que se cuenta, nadie tapa a nadie, los textos se leen y el giro cae cuando se dice.
7. **Retoques en el Editor.** Los títulos, los rótulos, los mensajes, las cifras, la frase del giro, el cierre y cada línea de
   subtítulos salen editables (palabras y tramo); `scripts/final.py` vuelve a dibujar con lo cambiado. También puede poner su foto o su
   clip en lugar de uno tuyo (`material`; regla 5 de [`MATERIAL.md`](../video-base/MATERIAL.md)).

El proyecto entregado queda limpio: `hacer.py` borra lo intermedio y deja `fuentes/`, `FUENTES.md`, `guion.md`,
`escenas.json`, `descripcion.txt`, `public/`, `revision/`, la portada y `out/`.

## Los videos de antes

Un `escenas.json` sin `mundo`, o un proyecto con `material.json` (`fondo`) y su video ya hecho, se abre en el Editor y se vuelve a
montar igual que siempre con el mismo `hacer.py`. Para pasarlo a su propio mundo, escribe sus `personajes` y sus lugares.
