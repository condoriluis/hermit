---
name: video-reddit
description: Hace una Historia narrada, vertical (TikTok, Reels, Shorts) u horizontal (YouTube). Un relato en primera persona con voz, donde cada parte tiene su propia escena (un lugar, una persona sin rostro, un chat, un objeto, una cifra y el giro) y algo cambia a la vista cada pocos segundos, con subtítulos palabra por palabra. Sirve para una historia del usuario, una de ficción o un hilo real que él pase. Úsala cuando pidan contar una historia, una confesión, un dilema, un relato narrado o un video de un hilo de internet.
---

# Historia narrada

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Lee su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md), [`VOZ.md`](../video-base/VOZ.md),
[`MATERIAL.md`](../video-base/MATERIAL.md), [`PORTADA.md`](../video-base/PORTADA.md) y [`FLOW.md`](../video-base/FLOW.md)
(con qué se genera una imagen: la línea `Imágenes:`) antes de empezar. Al usuario
nómbrale el estilo «Historia narrada»; `video-reddit` es solo el nombre de la carpeta.

Cuando te pidan un cambio en un video ya hecho, lee antes [`CONVERSAR.md`](../video-base/CONVERSAR.md).

## La esencia

Alguien cuenta algo que le pasó y uno necesita saber cómo acaba. Lo sostienen tres cosas:

- **El guion:** un dilema en la primera frase, un giro y un final, con punto de vista.
- **Lo que se ve es lo que se cuenta:** cada parte tiene su escena. Un video entero sobre un solo fondo no se hace, y
  `--revisa` lo rechaza.
- **El ritmo:** algo cambia a la vista cada 4 segundos como mucho. Tú pones las escenas; el director corta a otro
  encuadre cuando una dura más.

## Lo que no se negocia

- **De dónde sale la historia se dice** en `fuentes/historia.md` y en `origen`: `usuario` (le pasó o te la dio),
  `hilo` (un hilo real que te pasó) o `ficcion`. No busques hilos por tu cuenta.
- **Nada inventado se enseña como real.** La tarjeta de la publicación solo sale con un hilo real y sus datos de verdad.
  Sin hilo, el video abre con su escena más fuerte.
- **La ficción no se hace pasar por un caso real.** Con `origen` `ficcion`, la descripción que propongas dice que es una
  historia de ficción, y el video no lleva nombres de personas reales, lugares con fecha ni pruebas inventadas (un
  documento, una noticia, una captura con marca).
- **El hilo se cuenta, no se lee.** Con tus palabras y desde quien narra: `--revisa` rechaza doce palabras seguidas iguales.
- **Ninguna persona real generada con IA.** Las personas van dibujadas de espaldas, o en material con licencia sin rostro.
  Cambia los nombres y lo que permita reconocer a alguien.
- **Todo material con su fuente:** bancos con licencia, lo del usuario (`"origen": "usuario"`) o una ilustración que
  generaste (`"origen": "ia"`). `hacer.py` lo anota en `FUENTES.md`.
- El proyecto va en la ruta completa de la línea `Carpeta:` del mensaje. Sin ella, `reddit-<tema>`.

## El guion

- **Primera frase: el dilema**, ya empezado. «Cancelé la boda de mi hermana dos días antes. Y volvería a hacerlo.» Nada de
  saludos ni de «hoy te cuento».
- **Hechos concretos:** un sitio, una hora, una cantidad, lo que alguien escribió. Cada uno es una escena.
- **El giro** pasada la mitad: el dato que obliga a entender de otro modo lo anterior.
- **El final** cierra: qué pasó y qué piensa quien narra. La última frase puede dejar una pregunta de verdad, no un «sígueme».
- Frases cortas, para oírse. De 65 a 90 s es una buena medida; si el mensaje trae `Duración:`, esa manda
  ([`DURACION.md`](../video-base/DURACION.md)), a unas tres palabras por segundo.
- **Con `Duración: 65 a 90 s`** (para monetizar), de 200 a 230 palabras y `"monetizar": true` junto a `formato`:
  `--revisa` avisa si el guion no da para eso antes de pedir la voz, y `hacer.py` para si la voz o el video terminado no
  duran de 65 a 90 s. Lo que crece es la historia (un hecho, una consecuencia), no las pausas.

## Las escenas: `escenas.json`

```json
{
  "formato": "vertical",
  "origen": "ficcion",
  "tono": "hogar",
  "portada_titulo": "Cancelé su boda",
  "escenas": [
    { "palabra": "Cancelé la boda", "trato": "objeto", "dibujo": "anillo" },
    { "palabra": "Todo empezó", "trato": "lugar", "material": [{ "clip": "mixkit:4421", "desde": 2 }], "rotulo": "La cocina de mi madre" },
    { "palabra": "recibo", "trato": "cifra", "arriba": "Retiro", "cifra": "$4.800", "pie": "Los ahorros de mi hijo" },
    { "palabra": "Le escribí", "trato": "mensaje", "con": "Julia", "mensajes": [
      { "de": "yo", "texto": "¿Qué hiciste con ese dinero?" },
      { "de": "otro", "texto": "Es un préstamo", "palabra": "préstamo" }] },
    { "palabra": "Entonces miré", "trato": "giro", "frase": "La firma era la mía" },
    { "palabra": "Julia todavía", "trato": "persona", "dibujo": "puerta", "pose": "pie",
      "personas": [{ "pelo": "largo", "ropa": "acento" }, { "pelo": "corto", "ropa": "oscura" }] }
  ]
}
```

Cada escena entra en su `palabra` (de una a tres seguidas del guion, en orden; con `vez` si se repite) y dura hasta la siguiente.

| `trato` | Para qué | Lleva |
|---|---|---|
| `lugar` | Dónde pasa | `material` o `dibujo` (`ventana`, `puerta`, `calle`, `mesa`, `camino`), y `rotulo` si ayuda |
| `persona` | Quién, sin rostro | `material` a contraluz, o `dibujo` del lugar con `personas` (una o dos: `pelo` `corto`, `largo`, `recogido` o `capucha`; `ropa` `acento`, `clara`, `media` u `oscura`; `piel` `clara`, `media` u `oscura`) y `pose` (`espaldas` o `pie`) |
| `mensaje` | Lo que se escribieron | `con` (el nombre arriba del chat) y de 1 a 6 `mensajes`: `de` (`yo` u `otro`), `texto` y, si se dice en la voz, su `palabra` |
| `objeto` | Lo que importa | `material` enmarcado o `dibujo` (`carta`, `llave`, `anillo`, `maleta`, `telefono`, `caja`, `foto`), y `rotulo` |
| `cifra` | Una fecha, hora, suma o cantidad | `cifra`, `arriba`, `pie` y, si no se deduce, `forma` (`calendario`, `reloj`, `recibo`, `numero`) |
| `giro` | El momento en que todo cambia | `frase` (hasta 60 letras) y, si quieres, una `foto` detrás |

- **`material`** es una lista de 1 a 4 en `lugar`, `persona` y `objeto`, que se reparten la escena:
  `{"foto": "<ruta o referencia>"}` o `{"clip": "<ruta o referencia>", "desde": 1.5, "velocidad": 0.6}`, con `foco`
  `[x, y]` (de 0 a 1) si lo importante no está en el centro. Las referencias las da `video-documental/scripts/buscar.py`.
  En `mensaje`, `cifra` y `giro`, una sola `foto`, de fondo.
- **Prefiere material de verdad** para los lugares y los objetos concretos; el dibujo es para lo que no existe en un
  banco o no conviene enseñar. Mejor pocos y bien elegidos: ni el mismo dibujo ni la misma foto en dos escenas seguidas.
- **Los textos en pantalla son pocos y dicen algo que la voz no dice igual:** un rótulo es un lugar, una hora, un nombre.

### Que dos historias no se parezcan

- **`tono`**, según lo que se cuenta: `noche` (secretos, insomnio, lo que da miedo decir), `hogar` (familia, recuerdos),
  `frio` (trabajo, traición, trámites), `papel` (algo de hace años, cartas, documentos) o `calle` (rabia, humor, ciudad). Cambia los
  colores, la letra, los rótulos, el chat y los cortes. `--revisa` avisa si un video vecino reciente ya lo usa.
- Abre cada historia con un tratamiento distinto, el de su momento más fuerte, y no repitas el mismo orden de escenas.

## Un hilo real

Solo si el usuario te lo pasa. `origen` es `hilo`; su texto va en `fuentes/tema/post.md` y los datos de la tarjeta en
`post.json`, tal como están en el hilo: `subreddit`, `autor`, `tiempo`, `titulo`, `votos`, `comentarios` y `enlace`
(opcionales: `tema` `"claro"` y `verificado`). La tarjeta sale los primeros 3 segundos sobre la primera escena, que
entonces va sin `rotulo`. Si falta un dato, pregúntalo o cuenta la historia sin la tarjeta.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Ponlo en `formato`. Lo común a todos
los estilos está en [`FORMATO.md`](../video-base/FORMATO.md).

- **`Formato: vertical`** (1080×1920, TikTok, Reels, Shorts): todo lo que se lee queda entre lo que tapan las aplicaciones;
  los subtítulos, de tres palabras, debajo de la escena. La portada va de primer fotograma.
- **`Formato: horizontal`** (1920×1080, para YouTube): otra composición, no un recorte: la persona a la izquierda, el objeto
  con su rótulo al lado y subtítulos de cinco palabras. `portada.png` es la miniatura (1280×720), fuera del video.

## Pasos

1. **Crear el proyecto:** `python -I -B -X utf8 <skill>/scripts/nuevo.py <carpeta> [--vertical | --horizontal]`
2. **Historia y guion:** con la línea `Serie:`, la historia es la que pida ([`SERIES.md`](../video-base/SERIES.md)). `fuentes/historia.md` (de dónde sale y sus hechos) y `guion.md` (los títulos y las líneas en
   negrita no se narran).
3. **Escenas:** `escenas.json`, y se comprueba con
   `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta del proyecto> --revisa`: un segundo, sin red ni voz. Dice de
   una vez lo que falta. Arréglalo antes de gastar voz.
4. **Voz:** en `fuentes/voz/`, con `generar_voz` (`VOZ.md`). La música propia, si hay, en `public/musica.mp3`: suena baja y se
   aparta de la voz.
5. **Montaje:** el mismo comando sin `--revisa` (`--formato` manda sobre el del archivo). Baja el material, pone cada
   escena en su palabra según la voz, mezcla y masteriza el sonido a −14 LUFS, renderiza `out/reddit-<nombre>.mp4`, pone la portada
   (la de `portada.png` si la dejaste; si no, la del estilo: la imagen que abre la historia y `portada_titulo` en los
   bloques de su tono) y lo comprueba.
6. **Revisión:** mira `revision/hoja.png`. Cada parte enseña lo que se cuenta, los textos se leen, ninguna cara, y el
   giro cae cuando se dice.
7. **Retoques en el Editor.** Los rótulos, el chat, las cifras, la frase del giro, la tarjeta del hilo y cada línea de
   subtítulos salen editables (palabras y tramo); `scripts/final.py` vuelve a dibujar con lo cambiado.
   También puede poner su foto o su clip en lugar de uno tuyo (`material`; regla 5 de
   [`MATERIAL.md`](../video-base/MATERIAL.md)).

El proyecto entregado queda limpio: `hacer.py` borra lo intermedio y deja `fuentes/`, `FUENTES.md`, `guion.md`,
`escenas.json`, `public/`, `revision/`, la portada y `out/`.

## Los videos de antes

Un proyecto con `post.json`, `material.json` (`fondo`) y su video ya hecho se abre en el Editor y se vuelve a montar igual
que siempre con el mismo `hacer.py`. Para pasarlo a escenas, escribe su `escenas.json` y su `fuentes/historia.md`.
