---
name: video-clips
description: Saca clips verticales u horizontales de un video largo, para TikTok, Reels, Shorts o YouTube. Cada clip es un momento exacto del video — con su gancho, reencuadre al formato, subtítulos karaoke palabra a palabra y, si se quiere, algo propio (introducción narrada, tarjeta de contexto, comentario al final)— y cae en `out/redes/` listo para la cola de publicación. Úsala cuando pidan clips, cortos o momentos de un video, o cuando la sección Clips de Hermit manda un video a cortar.
---

# Clips de un video largo

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Lee su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md) y [`PORTADA.md`](../video-base/PORTADA.md) antes de empezar.

Cuando te pidan un cambio en un video ya hecho, lee antes [`CONVERSAR.md`](../video-base/CONVERSAR.md).

## La esencia

El mejor momento del video largo, vestido como clip: un corte exacto en borde de palabra, la tarjeta del gancho
leyéndose los primeros segundos, el reencuadre al formato de la red y los subtítulos karaoke que se siguen sin
desviarse. Varias salidas del mismo video, cada una con su nombre.

- **El corte manda:** `desde` y `hasta` salen de la transcripción palabra a palabra — nunca a ojo ni a la mitad de una frase.
- **El gancho se lee:** si el momento lo pide, `gancho` pone el texto sobre el video los primeros 2,5 s (Archivo Black, se apaga solo).
- **Mismo sello en todos:** misma tipografía de subtítulos, mismo loudness (−14 LUFS), mismo reencuadre — el canal se reconoce.
- **Se sabe de quién es el video** antes de cortar («De quién es el video», abajo). Lo ajeno se avisa y se corta igual: la decisión es del usuario.
- **Algo propio, montado:** la introducción, el contexto y el comentario entran sobre la imagen del video, que no se para.

## Lo que el usuario pidió y no se negocia

- **Solo momentos con sentido:** un clip es una idea completa que engancha sola; no se corta por duración, se corta por momento.
- **Sin inventar el contenido:** los tiempos salen de la transcripción real del video, no de lo que parece que se dijo.
- **La fuente se queda:** el video completo no se toca ni se borra; los clips son copias de momentos.
- El proyecto va en `<nombre>` (la ruta completa de la línea `Carpeta:` del mensaje: úsala tal cual). Sin ella, `clips-<tema>`.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical (lo normal para clips). Lo común a todos los estilos está en [`FORMATO.md`](../video-base/FORMATO.md).

- **`Formato: vertical`** (1080×1920): reencuadre 9:16 cubriendo el cuadro y cortando al centro; subtítulos en la franja baja con margen de seguridad. Es el formato de TikTok, Reels y Shorts.
- **`Formato: horizontal`** (1920×1080, para YouTube): reencuadre 16:9 igual. La portada no aplica: el clip abre con su imagen.

## Las otras líneas del mensaje

- `Duración:` ([`DURACION.md`](../video-base/DURACION.md)) es la meta de **cada clip**, no la suma: elige momentos que duren
  más o menos eso. La idea completa manda; si ninguno llega, dilo al proponerlos.
- `Serie:` ([`SERIES.md`](../video-base/SERIES.md)): de todos los momentos, propón los que cumplen lo que pide.
- `Voz:` ([`VOZ.md`](../video-base/VOZ.md)) es la de lo que se narra encima: la introducción y el comentario. El clip suena
  siempre con la voz de su video. Sin la línea no hay voz: no la pidas ni la generes, que lo escrito se lee sobre la imagen.
- `Imágenes:` ([`FLOW.md`](../video-base/FLOW.md)): la portada es un cuadro del clip con su título y no se genera. Solo si el
  usuario pide una generada, con lo que diga la línea.

## De quién es el video

**Antes de cortar, una sola pregunta por video**, corta: «¿El video es tuyo, de alguien que te dio permiso o de otra persona?».
Si ya lo dijo en su mensaje, no se pregunta. Sin respuesta, `hacer.py` no corta. Va en `cortes.json`:

- Suyo: `"de_quien": {"es": "propio"}`.
- Con permiso: `{"es": "permiso", "quien": "…", "como": "…"}`. `como` es lo que contó, con sus palabras («me dijo que sí por
  mensaje»). Nadie lo comprueba, y no lo mejores. Queda en `permiso.txt`, que es para el usuario: **no se publica, no se
  manda ni se cita** en una descripción.
- De otra persona: `{"es": "ajeno", "quien": "…"}`. El script imprime el aviso: díselo tal cual, una vez, y sigue. No des
  opiniones de leyes ni digas que algo es seguro, que una red lo permite o que dará vistas o dinero.

Si no es suyo, el clip dice de quién es unos segundos (`"credito": false` lo quita). Eso no es un permiso.

## Algo propio

Son tres piezas opcionales por clip. Con un video ajeno, **propónlas** y di por qué: con ellas el clip también dice algo del
usuario. Con uno suyo, solo si el momento no se entiende solo. Lo que digan sale del video o del usuario; no inventes datos.

```json
"intro": {"texto": "Aquí nadie paga multas. Y un día volvió un libro.",
          "planos": [{"desde": 31.2, "x": 0.7, "y": 0.36}, {"desde": 24.0, "palabra": "Y un día", "x": 0.3, "y": 0.37}]},
"contexto": {"titulo": "Puerto Lirio", "lineas": ["900 vecinos", "Sin biblioteca"], "en": 4.6},
"cierre": {"frase": "Usaron lo que ya estaba ahí", "texto": "Nadie esperó un edificio. Usaron lo que ya estaba ahí.", "pregunta": "¿Y en tu barrio?"}
```

- **`intro`**: se dice tras el gancho, sobre planos del mismo video sin su sonido. Una o dos frases (6 a 9 s) que den lo que falta para
  entender el momento, sin contar el final. `planos` elige qué se ve y con qué palabra entra cada uno.
- **`contexto`**: una tarjeta sobre el clip en marcha: un título y de 1 a 3 datos. `en` es el segundo en que se nombra;
  `dura` (2,5 a 10) y `sitio` (`arriba`, `abajo`, `arriba-derecha`, `abajo-derecha`) son opcionales.
- **`cierre`**: tu comentario junto a la imagen, que sigue en marcha. `frase` es lo que se lee en grande, `texto` lo que se
  narra y `pregunta` lo último. Una opinión concreta, no un «síguenos».
- `firma` (arriba del todo) es el nombre de quien comenta: así se sabe quién habla. `musica`, una pista del proyecto, muy bajo.
- **La voz** de cada pieza va en `fuentes/voz/<n>-<nombre>-intro.wav` y `-cierre.wav`: es la `salida` que le pides a
  `generar_voz`, una por pieza.

## Los ganchos

`gancho_forma` viste el lote entero: letra, sitio, entrada, paneles y transición. Es una por lote, y se elige por el tema:

| `gancho_forma` | Cómo es                                               | Para                          |
| -------------- | ----------------------------------------------------- | ----------------------------- |
| `clasico`      | El de siempre, si no se elige: un renglón, 25 letras  | Lo que ya tenía este sello    |
| `placa`        | Cada renglón en su placa, y la clave en la del acento | Consejos, tecnología, datos   |
| `golpe`        | Letra enorme al centro, abajo, palabra a palabra      | Noticias, retos, confesiones  |
| `titular`      | Letra de periódico, a la izquierda, sobre sombra      | Entrevistas, historias        |
| `margen`       | Columna alta junto a un filete                        | Deporte, negocios, ciencia    |

`gancho_resaltar` es la parte que va en el acento y `gancho_sitio` (`arriba`, `abajo`, `medio`) lo mueve; sin él, va donde
no tape una cara. Hasta 7 palabras: se lee en medio segundo. Salvo en `clasico`, los subtítulos y el acento salen del sello.
Con `clasico` y algo propio, pon `"subtitulos": "archivo"`: los de siempre serían una tercera letra.

## Seguir a quien habla

Si hablan varios, `tomas` dice a quién se mira: `[{"desde": 12.4, "x": 0.29, "y": 0.37}, {"desde": 15.1, "x": 0.71, "y": 0.36,
"zoom": 1.2}]`. `x` y `y` son el centro de la cara en el video (0 a 1) y `desde`, el segundo en que empieza a hablar. Mide las
caras en un cuadro del video, no a ojo. Con una sola persona, cambia el `zoom` cada 3 o 4 s.
Cada toma se acerca o se aleja despacio, y en horizontal nadie más queda partido por el borde: la toma se cierra hasta que sale entero o no sale.

## Un minuto, si lo pide

`"monetizar": true` (del lote o de un clip) dice qué clips llegan a 65 s. No alarga ninguno: dile cuáles no llegan y que elija.
Es una duración, no una promesa de ingresos.

## La compilación

Solo si la pide: los clips seguidos en un video horizontal con capítulos, en `out/redes/compilacion.mp4`, y sus tiempos en
`capitulos.txt`, listos para pegar en la descripción. Lleva `compilacion` en `cortes.json` y se hace con `--compilacion`:

```json
"compilacion": {"titulo": "El barco que presta libros", "resaltar": "presta libros", "orden": [3, 1, 2],
                "razon": "Abre lo que más está en juego", "cierre": {"frase": "A veces basta con prestar", "pregunta": "¿Y tú?"}}
```

El orden es una decisión, con su `razon`: abre el más fuerte, no el primero del archivo. El `titulo` de cada corte es el nombre de su
capítulo. Los ganchos de los clips no se repiten, y el
`cierre` del último clip lo reemplaza el de la compilación. La voz de su final va en `fuentes/voz/compilacion-cierre.wav`.

## Pasos

1. **Fuente.** Si el mensaje trae una URL, se baja y transcribe de una vez:
   `python -B <base>/scripts/fuente.py <url> fuentes/tema` — deja `video.mp4` (hasta 1080p), `video.info.json`
   (título, canal, fecha, duración), `voz.wav` y `transcripcion.json`/`.txt` con los tiempos de cada frase. Sirve
   para YouTube, X e Instagram; si YouTube pide «confirm you're not a bot» el script ya reintenta solo. Pregunta
   de quién es el video, si no lo ha dicho. Si la URL falla del todo, se lo dices; no se inventa el
   contenido. La fuente de `cortes.json` apunta a ese `video.mp4`.
2. **Momentos.** Con la transcripción delante se proponen los cortes al usuario: cada candidato con `desde`/`hasta`
   en segundos (borde de frase, nunca a media palabra), el `nombre` en slug y por qué engancha. El usuario elige;
   los descartados no se cortan. Un video largo suele dar de 3 a 8 clips buenos; no se fuerza el número.
   **Los tiempos se escriben siempre en el chat como `m:ss`** (minutos:segundos, segundos de 00 a 59): `0:18–0:39`,
   `1:05–1:47`. Nunca `mm:ss` con segundos de dos cifras inventados ni decimales sueltos: un `39:80` no existe y
   confunde. En `cortes.json` sí van en segundos con decimal (`39.8`), tal cual salen de la transcripción.
3. **Cortes.** Primero `guion.md`: el plan ya aprobado, en prosa legible — una tabla o lista con cada momento,
   su tiempo en `m:ss`, su `gancho` y por qué funciona (es lo que se ve en la pestaña Guion del estudio). Se escribe con la herramienta de archivos, no por consola: por consola se pierden los acentos (`?`). Después,
   `cortes.json`: cada clip elegido con `desde`/`hasta` en segundos, `nombre`, `gancho` opcional (≤ 80
   caracteres, lo que se lee al abrir) y `subtitulos` (`minimal`, `top`, `archivo`, `varela`, `crimen` o `ninguno`; `minimal` por omisión — cada uno con su letra: Bebas Neue, Anton, Archivo Black, Varela Round y Courier Prime; `centro`, el minimal al centro del cuadro, sigue valiendo en el motor solo por cortes viejos). `portada_titulo` es el titular de la portada en vertical (2 a 5 palabras, hasta 60 caracteres) y se escribe
   como un gancho, no como un resumen: la cifra, el nombre o la promesa que obliga a ver el clip. Nada de
   «explicado», «análisis» ni «todo sobre» — eso describe el contenido en vez de venderlo. Con el video de la
   caída de Microsoft: «80 % en 2 horas» y «Un correo que intoxicó a 15» enganchan; «Explicación del efecto
   dominó» no. En vertical se escribe siempre; sin él, la portada usa el gancho limpio. `ninguno` es para cuando la fuente ya trae sus subtítulos quemados: los nuestros se cruzarían con los suyos — se ve en las hojas de la revisión.
   **El acento del clip** (`acento`, opcional): el golpe de color que lo viste — `amarillo` (#ffe600), `rojo`,
   `naranja`, `verde`, `cyan`, `azul`, `morado`, `rosa` o un #RRGGBB. Se elige por tema, no al azar: noticias y
   caídas → `rojo`; dinero, ofertas y logros → `amarillo` o `verde`; tecnología e IA → `cyan`; misterio y true
   crime → `morado`; historia o empatía → `naranja`; nada que ver → se omite y el clip queda en blanco. El mismo
   acento pinta la palabra activa de los subtítulos karaoke. Para la portada (solo vertical): `portada_resaltar`
   es la palabra o frase del título que va en el acento — el número o la promesa («80 %», «en 2 horas», «sin
   permiso») — y `portada_fuente` la letra: `anton` (potente, para cifras y noticias), `archivo` (la del gancho,
   por omisión), `bebas` (directa), `courier` (investigación, expediente) o `varela` (cercana, historias).
   `reencuadre` es `auto` (el motor mide las caras del tramo y elige solo: cara grande la mayor parte del tiempo → `persona`; si no → `difuminado`; sin datos → `centrado`), `centrado` (recorte al centro: para quien habla quieto en el medio), `difuminado` (el cuadro entero nítido sobre su imagen borrosa de fondo: para videos que enseñan pantallas, tablas o slides — recortar ahí perdería la mitad del contenido) o `persona` (la cámara sigue a quien habla: el motor detecta las caras del tramo y panea suave con zona muerta — para presentadores que se mueven o están a un lado; si no detecta caras o el Python no lleva OpenCV, sale `centrado`). Se elige por corte, mirando las hojas. `formato` del JSON manda sobre `--formato`. Los tiempos van en segundos del video fuente.
4. **De quién y qué añade.** `de_quien` en `cortes.json` y, con el sí del usuario, `intro`, `contexto` y `cierre`; si hay voz elegida, genera la de cada pieza.
5. **Render.** Se corre `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta del proyecto> [--formato vertical|horizontal] [--revisa] [--otra-vez <n>] [--compilacion]`. Valida en un segundo (`--revisa`, sin red ni voz; avisa también si un corte cae mientras se habla), y por cada corte: lo corta y reencuadra, lo masteriza a −14 LUFS, le quema los subtítulos karaoke de su estilo y le hace su hoja en `revision/`. Los clips quedan en `out/redes/<n>-<nombre>.mp4` — la carpeta que la cola de redes publica, un video por corte. En vertical cada clip lleva portada ([`PORTADA.md`](../video-base/PORTADA.md)): la suya en `portada/<n>-<nombre>.png` si la pones, la compartida del proyecto, o una que el motor genera del propio clip con su gancho.
   Cada clip deja además su proyecto del Editor en `editor/<n>-<nombre>/`: el video sin textos y, como filas que la
   persona cambia a mano, el gancho, cada línea de subtítulos y todo lo propio. No escribas ahí: para cambiar un clip se cambia `cortes.json`.
6. **Revisión.** Se miran las hojas: que el corte abra donde tiene que abrir, que el gancho se lea entero sin tapar una cara y se apague, que lo propio no pise a quien habla, y que ninguna palabra quede cortada ni tapada. El clip que no convence se corrige en `cortes.json` y se vuelve a correr: solo se rehacen los que cambiaron.
   **Si la persona ya editó ese clip en el Editor, no se rehace solo:** el script lo dice con «⚠ El clip N … no se
   rehízo». Pregúntale antes de seguir, contándole que el clip vuelve a salir de `cortes.json` y que su edición se
   guarda aparte, en `recortes.anterior.json`. Solo si dice que sí, corre de nuevo con `--otra-vez N` (varios:
   `--otra-vez 1,3`; la compilación, `--otra-vez compilacion`). Nunca lo pongas por tu cuenta.
