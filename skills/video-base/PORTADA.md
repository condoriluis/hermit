# La portada

Todo vídeo vertical, de cualquier estilo, empieza con su portada: un solo fotograma (un trigésimo de segundo) que
TikTok, Reels y Shorts enseñan de portada y en la cuadrícula del perfil. Se hace al final, cuando el vídeo ya está
renderizado, y no se pregunta: va siempre. El vídeo horizontal no la lleva dentro: la suya es la miniatura de YouTube
([abajo](#en-horizontal-la-miniatura-de-youtube)).

El usuario también la cambia desde el Editor: el recuadro «Portada» al principio de la pista de video importa una
imagen (la escala y recorta a su tamaño en el mismo archivo que pega `unir.py`) o te pide otra; tú puedes ponerla con la
acción `setCover` del MCP `editor`. En la pestaña «Cuadro del video» del mismo diálogo elige un cuadro del vídeo y le
edita el título encima (texto, palabras resaltadas, tamaño, altura, contorno y sombra); «Aplicar» la dibuja con
`portada_sin_ia.mjs` y la página de `scripts/portada_html.mjs`, la misma que enseña su vista previa.

**`portada.json`**, junto a `portada.png` (o `portada/<nombre>.json` junto a `portada/<nombre>.png`), guarda el título
que propusiste y los ajustes de esa pestaña. `portada_sin_ia.mjs` lo escribe solo. Si haces la portada de otra forma
(con imagen generada), escríbelo tú, con el título que propones y la letra y el color del estilo, para que el usuario
parta de ahí:

    {"version": 1, "propuesto": "<EL TÍTULO>", "fuente": "<ruta a la letra del estilo>", "color": "<el de su título>", "resaltar": "<las palabras de color>"}

`fuente` es relativa a la carpeta del JSON o absoluta; `color`, un `#rrggbb` o un nombre de CSS. Lo demás
(`titulo`, `t`, `tamano`, `posicion`, `contorno`, `sombra`) lo pone el Editor.

## Cómo se ve

- **Del estilo del vídeo.** Sus colores, su letra, su personaje y su mundo: quien la ve en el perfil la reconoce como
  de la serie. Por eso Codex la hace mirando cuadros del propio vídeo (abajo), y lo que la skill del estilo diga de la
  suya (su personaje, su letra, su sello) gana sobre lo de aquí.
- **Se lee en miniatura.** En la cuadrícula del perfil mide unos 120 px de ancho: de 2 a 5 palabras enormes (la
  promesa o la pregunta del gancho, no la primera frase del guion), en el idioma de la pieza y con sus acentos, con
  contraste fuerte (contorno o sombra). Un solo protagonista grande: la cara, el objeto o la escena que cuenta el vídeo.
  Nada de letra chica, logos sueltos ni marcos.
- **Dentro de lo que se ve.** En 1080×1920, el texto y el protagonista van entre los 300 y los 1350 px de alto y los
  120 y los 860 de ancho: arriba y abajo la cuadrícula recorta a 3:4, abajo tapan el texto y la música, y a la derecha
  los botones. Fuera de esa caja, solo fondo.

## Hacerla

En la raíz del proyecto, `portada.png` (si el proyecto entrega varios vídeos, uno por vídeo en
`portada/<nombre del vídeo>.png`).

Si el `hacer.py` del estilo tiene `--imagenes`, la pide él, de fondo mientras hace el vídeo (`scripts/portada_ia.py`): pásale
lo de la línea `Imágenes:` (`chatgpt`, `gemini` o el modelo de Flow) y no hagas otra. Lo de abajo es para los demás.

Si el mensaje trae `Imágenes: genéralas en Google Flow…`, la imagen va con `generar_imagen` y formato `9:16`
([FLOW.md](FLOW.md)); con `Imágenes: genéralas con Gemini…`, igual y con `motor: "gemini"`. Son los pasos de abajo, con los tres cuadros en `referencias` y el pedido sin su primer párrafo,
diciendo `vertical 9:16` en vez de `vertical 2:3 (1024x1536)`, a `portada.jpg`. Flow la deja en ~768×1376: la pasas
a `portada.png` **a 1080×1920** antes de seguir, o se estira blanda al pegarla:
`ffmpeg -nostdin -v error -y -i portada.jpg -vf "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920" portada.png`
(y en horizontal, `scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720`). Sigue en el
paso 4. Si `generar_imagen` o `estado_flow` la deja en fila porque ninguna cuenta puede ahora (frenadas, sin sesión o
sin créditos), **no la esperes consultando**: Hermit la reintenta solo a la hora que dice y no se gasta nada. Haz la
provisional del paso sin-cuenta (`portada_sin_ia.mjs`), dilo una vez —«la de Flow sale sola; dime "cámbiala" cuando
esté»— y cierra el turno. Si `portada.jpg` llega en el mismo turno, síguela a `portada.png` como siempre.

Si no, primero `codex login status`: sale con 0 si hay una cuenta de ChatGPT conectada. **Sin ella** (sale con otro código,
o `codex` no está), la imagen no se genera: la portada es un cuadro del propio vídeo con el título encima, y se le dice
al usuario una vez, en llano, que con su cuenta de ChatGPT conectada (Opciones → Agentes) la portada sale mejor:

    node <base>/scripts/portada_sin_ia.mjs out/<video>.mp4 portada.png --titulo "<EL TÍTULO>" --t <s> [--fuente <la letra del estilo>] [--color <el de su título>]

`--t`, el segundo de su mejor momento: el protagonista grande y a la vista, sin texto del vídeo encima del centro.
`--resaltar "<palabras>"` pinta esas palabras del color. Sin más banderas, el título se ajusta solo al centro de la caja;
`--tamano <px>`, `--posicion <0 arriba … 1 abajo>`, `--contorno <em>` y `--sombra <0…1>` lo fijan (son las del Editor).
Mírala (paso 4) y sigue en el paso 5. **Con ella:**

1. Tres cuadros del vídeo terminado de referencia, de su mejor momento:
   `ffmpeg -nostdin -v error -ss <s> -i out/<video>.mp4 -frames:v 1 -vf scale=540:-2 portada/ref-1.jpg` (y 2 y 3).
   Si la haces mientras renderiza, aún no hay vídeo: sácalos de los cuadros de la revisión (en El Diff,
   `revision/bNN_95.jpg`) con el mismo comando.
2. El pedido, en inglés, a `portada/pedido.txt`. `in Spanish` es el idioma del título: en una pieza en inglés
   ([`IDIOMA.md`](IDIOMA.md)) escribe `in English`, también en el horizontal, y nada más cambia.

   ```
   Use your built-in image_gen tool (do not draw with code). Generate one image with image_gen, then copy the PNG from $CODEX_HOME/generated_images/... into this working directory as portada.png. Reply only with the file name.

   portada.png: a vertical 2:3 (1024x1536) cover image for a short video on TikTok and Instagram Reels. It must look like it belongs to the same video as the attached frames: same art style, colors, typography, characters and world. <LO QUE PIDE EL ESTILO, de su skill> <QUÉ SE VE: el protagonista y la escena, en una frase>. Big bold title text in Spanish, exactly: "<EL TÍTULO>" (keep every accent), huge — the title block fills at least 15% of the image height — high contrast with a thick outline or shadow, readable at thumbnail size. Keep the title and the main subject inside the central area: between 20% and 66% of the height and between 20% and 75% of the width. The title in two or three lines, no wider than 55% of the image. The main subject complete (never cut by a straight edge), not too big: its bottom ends above 66% of the height. The edges are background only, no text near them. No other text, no logos, no watermarks, no borders, no UI.
   ```

3. `codex exec --skip-git-repo-check -s workspace-write -C portada -i portada/ref-1.jpg -i portada/ref-2.jpg -i portada/ref-3.jpg - < portada/pedido.txt`
   (tarda 30–85 s; varias se piden a la vez). Si no copió el archivo, no la pidas otra vez: en Windows el sandbox de
   Codex suele fallar al copiar («setup refresh had errors»), pero la imagen ya está en
   `~/.codex/generated_images/<id>/` (la más nueva): cópiala de ahí (25 de octubre). Muévela a `portada.png`.
4. **Mírala** entera y en chico (`-vf scale=120:-2`): que el título diga exactamente lo pedido, con sus acentos, que
   se lea en chico y que nada importante quede en los bordes. **Es un gate, no una sugerencia: una portada que no
   pasa no se entrega.** Si el título no se lee en la miniatura, se ve tímido (su bloque no llega ni al 15 % del
   alto), se sale de la caja central, el protagonista queda cortado o el texto queda fuera de lugar, se pide otra
   vez diciendo qué corregir, las veces que haga falta — «queda un poco ancho» o «se ve pequeño» también es
   fallar. Lo que más falla es el título o el protagonista demasiado grandes (se
   salen por arriba o bajan a la zona del texto).
   Con Flow, pedirla otra vez corrige el título y los lados, pero el piso se queda donde lo trae la referencia (1 de
   noviembre). Si lo de abajo pasa poco de los 1350 px y arriba sobra aire, súbela sin generar otra: 60 px, con la calle
   reflejada debajo, y `subida.png` reemplaza a `portada.png`:
   `ffmpeg -nostdin -v error -y -i portada.png -vf "scale=1080:1920,split[a][b];[b]crop=1080:60:0:1860,vflip[p];[a]crop=1080:1860:0:60,pad=1080:1920:0:0[c];[c][p]overlay=0:1860" subida.png`
5. `node <base>/scripts/portada.mjs out/<video>.mp4 portada.png`. La pone como primer fotograma, en el mismo archivo;
   correrlo otra vez cambia la portada, no suma otra. El `final.py` de cada estilo la vuelve a poner sola si
   `portada.png` ya existe, así que un render nuevo no la pierde. Codifica solo ese fotograma, con los mismos ajustes
   de x264 que el vídeo, y lo pega delante sin recodificar el resto (un segundo, sin segunda compresión); si el vídeo no
   lo deja, lo recodifica entero, como antes, y lo dice. El Diff no usa `portada.mjs`: su `final.py` la renderiza como
   un tramo más.

## En horizontal: la miniatura de YouTube

YouTube no enseña el primer fotograma: enseña la miniatura que se sube aparte. Así que en un vídeo horizontal
`portada.png` es esa miniatura, de 1280×720, y **no entra en el vídeo**: no se corre `portada.mjs` y el `final.py` del
estilo no la pega. Hermit la ofrece al programar el vídeo en YouTube. Se hace como la de arriba, con estos cambios:

- **Cómo se ve.** Del estilo del vídeo y legible en chico, igual que la vertical: en las listas de YouTube mide unos
  170 px de ancho. El título a un lado (de 2 a 5 palabras, no más de 45 % del ancho) y el protagonista al otro. Nada
  en el 5 % de cada borde ni en la esquina de abajo a la derecha, donde YouTube pone la duración.
- **Sin cuenta de ChatGPT:** `portada_sin_ia.mjs` con `--horizontal`.
- **Con ella:** los cuadros de referencia, a `scale=960:-2`. En el pedido, la segunda línea cambia por esta (lo demás,
  igual):

  ```
  portada.png: a horizontal 3:2 (1536x1024) thumbnail for a YouTube video. It must look like it belongs to the same video as the attached frames: same art style, colors, typography, characters and world. <LO QUE PIDE EL ESTILO> <QUÉ SE VE>. Big bold title text in Spanish, exactly: "<EL TÍTULO>" (keep every accent), huge — the title block fills at least 15% of the image height — high contrast with a thick outline or shadow, readable at thumbnail size. The title on one side, in two or three lines, no wider than 45% of the image; the main subject on the other side, complete (never cut by a straight edge). Keep the title and the main subject between 15% and 85% of the height (the top and bottom get cropped to 16:9) and away from the bottom-right corner (YouTube covers it with the video length). The edges are background only. No other text, no logos, no watermarks, no borders, no UI.
  ```

  Y se recorta a 16:9: `ffmpeg -nostdin -v error -i <la generada>.png -vf "scale=1280:-2,crop=1280:720" portada.png`.
- **Mírala** entera y en chico (`-vf scale=240:-2`), como en el paso 4.
