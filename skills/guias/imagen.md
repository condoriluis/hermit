# Hacer una imagen

Para una imagen suelta y para la de una publicación, un artículo o una presentación. Dice con qué se genera, en qué
proporción y qué hacer si falla; qué se ve en ella lo dice tu skill.

## Las líneas del mensaje

Las pone Hermit con lo que el usuario eligió y mandan sobre tu skill. Si después pide otra cosa en el chat, vale lo último
que dijo.

- `Carpeta:` es la carpeta del hilo, en ruta completa. Lo que entregas va en su raíz, salvo que tu skill diga otra.
- `Formato:` es la proporción: `1:1`, `9:16`, `16:9`, `4:3` o `3:4`. `vertical` es 9:16, `horizontal` es 16:9 y `cuadrada`
  es 1:1. Sin la línea, la que diga tu skill.
- `Idioma:` (`español latino (es-419)` o `inglés (en)`) es el de la pieza, no el de tus respuestas: el texto dibujado dentro
  y el título o nombre que verá el usuario. El idioma del pedido no lo cambia. Sin la línea, español.
- `Imágenes:` dice con qué se genera:

| Línea | Cómo |
|---|---|
| `Imágenes: genéralas en Google Flow con <modelo> …` | `generar_imagen` del MCP `flow` (en Claude, `mcp__flow__generar_imagen`), con ese `modelo`. No uses Codex |
| `Imágenes: genéralas con Gemini …` | La misma `generar_imagen`, con `motor: "gemini"` y sin `modelo`: no tiene |
| `Imágenes: con ChatGPT …` | Codex y su `image_gen` (abajo) |
| Sin la línea | Lo que esté conectado: Flow si hay cuenta de Google; si no, ChatGPT |

Las imágenes no gastan créditos con ninguno: no pidas permiso de gasto.

Sin `modelo` ni `motor`, `generar_imagen` usa lo que el usuario eligió; si pides otra cosa no genera, salvo que él te la haya
pedido en el chat: entonces, con `pedidoEnElChat: true`.

## El pedido

- **El prompt va en inglés** y es concreto: sujeto, estilo, luz y encuadre.
- **La composición se piensa para su proporción.** En las altas se apila: el sujeto al centro, con aire arriba y abajo. En
  las apaisadas, el sujeto va a un tercio y el resto ocupa el ancho.
- **El texto dentro**, solo si la pieza lo lleva: una frase corta, entre comillas en el prompt, en el idioma de la pieza y
  con sus acentos. Nunca 3 o 4 frases en una imagen, ni una marca de agua: el generador las escribe mal.
- **Nunca una persona real identificable**, ni personajes o marcas de otros: lo generado es original.

## Con Flow o con Gemini

`generar_imagen` lleva:

- `prompt`.
- `formato`: la proporción (`9:16` si no lo pones). Las cinco salen nativas; en Gemini, Hermit la añade al prompt.
- `salida`: un `.jpg` en ruta absoluta.
- `referencias`: imágenes en ruta absoluta (`.png`, `.jpg` o `.webp`), para que salga el mismo personaje, objeto o estilo.
- `escena`: un nombre fijo por imagen (`gato-neon`), para que los rechazos se cuenten aunque cambies el archivo.

Tarda de 20 a 90 s. Si no acabó en 40 s, te da un id: sigue con lo que no la necesita y espérala con `estado_flow`. Si son
varias, pídelas seguidas: Hermit las pone en fila y las genera con calma.

Pide `_<nombre>.jpg` (lo que empieza por `_` no sale en la galería) y pásalo a PNG:
`ffmpeg -nostdin -v error -y -i _<nombre>.jpg <nombre>.png`. Con el PNG hecho, borra el `.jpg` y su `.huella`: si no, la
imagen se ve dos veces.

## Con ChatGPT

1. `codex login status`: sale con 0 si hay cuenta.
2. El pedido, en inglés, en un `.txt`. Empieza así: «Use your built-in image_gen tool (do not draw with code). Generate one
   image with image_gen, then copy the PNG from $CODEX_HOME/generated_images/... into this working directory as
   <nombre>.png. Reply only with the file name.»
3. `codex exec --skip-git-repo-check -s workspace-write -C <carpeta> - < pedido.txt`, con `-i <ruta>` por cada referencia.
   Tarda de 30 a 85 s; varias se piden a la vez.
4. Si no copió el archivo, no la pidas otra vez: en Windows suele fallar la copia, pero la imagen ya está en
   `~/.codex/generated_images/<id>/`. Toma la más nueva. Con el PNG en su sitio, borra el `.txt`.

**La proporción:** `image_gen` solo hace 1:1, 2:3 (1024×1536) y 3:2 (1536×1024). Para 9:16 y 3:4 pide 2:3; para 16:9 y 4:3,
3:2. Di en el pedido la proporción final y que en los bordes que se van solo haya fondo: a los lados en 9:16, arriba y
abajo en las otras tres. Después recorta; esto es para 9:16, y en las demás cambian los dos números:
`ffmpeg -nostdin -v error -y -i _cruda.png -vf "crop=w='min(iw,ih*9/16)':h='min(ih,iw*16/9)'" <nombre>.png`.

## Las proporciones

Cada imagen nace en la suya. No recortes la de otro formato para salir del paso: el recorte de arriba vale porque se
compuso para él. Si la misma pieza va a dos sitios (9:16 y 1:1), son dos imágenes, cada una con su prompt.

## Mírala siempre

Ábrela antes de entregarla: que sea lo pedido, sin letras rotas ni nada cortado, y con el texto exacto y en su idioma. Si
algo no salió, pide solo esa otra vez y di qué corregir. Si lo demás quedó bien, pasa el intento fallido como referencia y
pide solo ese cambio.

## Si falla

Dile al usuario el error en llano; no repitas a ciegas.

- **Sin cuenta, o se fue la sesión:** que conecte la de Google en Opciones → Voz o agregue una en Opciones → Google Flow; la
  de ChatGPT, en Opciones → Agentes. No cambies de motor por tu cuenta: ofrécelo.
- **Ninguna cuenta puede ahora:** no es un error. El pedido queda esperando y Hermit lo reintenta solo a la hora que dice.
  No lo pidas otra vez ni lo consultes sin parar: di cuál falta y termina lo demás.
- **«Actividad inusual»:** Hermit ya probó con otra cuenta. Si ninguna pudo, queda esperando, como arriba.
- **Pide confirmar los derechos de las imágenes** (con referencias): que lo haga el usuario en Opciones → Google Flow o en
  «Confirmar derechos», junto al menú Imágenes. No lo decidas tú. Lo que no lleva referencias sigue.
- **Primera vez con una cuenta, o no dejó crear un proyecto:** que abra Flow con ella en Opciones → Google Flow y acepte su
  aviso.
- **Rechazo por contenido** (una marca, un personaje, una persona real): otra cuenta no lo arregla. Cambia de verdad lo que
  se ve y pídela con la misma `escena`; si vuelve a caer, una versión del todo original. A la tercera queda bloqueada: sigue
  con las demás y di cuál faltó y por qué.
- **Fallo técnico** («no se pudo generar»): no cuenta como rechazo; pídela otra vez.

## Conversar

Cuando piden un cambio en una imagen que ya está:

- **Mira la de ahora** y su prompt antes de tocar nada.
- **El cambio más pequeño que lo cumple:** pásala en las referencias y pide solo eso. Lo demás sigue igual, también el
  motor, la proporción y el idioma elegidos. Las otras imágenes no se tocan.
- **Pregunta solo** si hay dos sentidos de verdad y equivocarse obliga a rehacerla, o si algo cuesta dinero. Lo pequeño se
  decide y se dice.
- **Contesta en 1 a 3 líneas:** qué cambió y qué sigue, sin rutas ni registros. Si algo no salió, eso va primero.
