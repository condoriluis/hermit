# El idioma de la pieza

Lo elige el usuario en Hermit, en cada pieza, y llega en una línea del primer mensaje:

- `Idioma: español latino (es-419)`
- `Idioma: inglés (en)`

Solo la traen las cards que hacen más de un idioma (`idiomas` en `cards.json`). Sin la línea, la pieza va en español, como
siempre, salvo que el pedido diga otra cosa.

- **Es el de la pieza, no el tuyo.** En qué idioma le contestas al usuario lo dicen tus instrucciones, y puede ser otro:
  se puede pedir en español una imagen en inglés, y al revés.
- **El pedido no lo cambia.** Un tema escrito en español con `Idioma: inglés (en)` sale en inglés. Si el usuario te pide
  después otro idioma en el chat, vale lo último que dijo.
- **Se escribe en ese idioma desde el principio**, no se traduce al final: una frase traducida palabra por palabra se nota
  y no cabe igual.

## Qué lo sigue

| Qué | Cómo |
|---|---|
| El guion y la voz | Todo lo que se dice, con los giros de quien lo habla: español latino neutro (de tú, sin voseo ni «vosotros») o inglés de Estados Unidos |
| El texto en pantalla | Rótulos, tarjetas, etiquetas de un gráfico, el cierre y lo que se dibuja dentro de una imagen |
| El título y la descripción | Los de la pieza y los de su publicación, con sus hashtags |
| Los subtítulos | En el idioma en que se habla |
| La portada | Su título; también la miniatura de YouTube |
| Las cifras | En inglés, `1,234.5`, `$1.5 million`, `50%` y `July 4, 2026`. En español, `1,234.5` y `50 %`: «1,3» se ve `1.3` en los rótulos y en los subtítulos, lo escriba como lo escriba el guion |

## Qué no cambia

- Los nombres de archivos y carpetas que pide la skill (`guion.md`, `lista.json`), las claves de un JSON y las líneas que
  pone Hermit: los leen los programas.
- Los nombres propios, las marcas y una cita: la cita va traducida en el texto, y se dice de quién es.
- El prompt para generar una imagen o un clip, que va en inglés en los dos casos. El texto que se dibuja dentro va entre
  comillas y en el idioma de la pieza.

En el repo de Hermit, `npm run comprobar-skills` falla si una card ofrece otro idioma y su skill no enlaza este archivo.
