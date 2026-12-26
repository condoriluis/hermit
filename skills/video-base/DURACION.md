# La línea `Duración:`

Cuando el usuario elige una duración en el compositor de Hermit, el mensaje trae
`Duración: <lo elegido>` (por ejemplo `45 s`, `1 min`, `2 min`). Lo que significa depende del estilo, y lo dice su
card: con `clips` arma el video con clips de Flow y reparte la duración entre ellos; sin `clips`, la duración es la
del video terminado y el estilo la usa como mejor le sirva. Sin la línea, la que pida el guion o el material.

## Para monetizar: `Duración: 65 a 90 s`

Es la opción «Para monetizar» del compositor. El video terminado dura de 65 a 90 s, con las dos puntas incluidas, medido en
el archivo final y no en el guion. No promete nada: no digas al usuario que el video se va a pagar ni que se va a hacer
viral.

- **Más historia**, no más tiempo: un hecho, una consecuencia o una prueba que el corto no tenía. Nunca voz más lenta,
  escenas repetidas, silencio ni relleno.
- **Manda sobre la duración que traiga tu guía.** Si tu estilo tiene su estructura para 65 a 90 s (`video-stickman`,
  `video-politica`, `video-top`), usa esa; si no, reparte la suya en ese tramo.
- **El guion, de 200 a 230 palabras**, como guía: caben si la voz lee de 2,6 a 3 por segundo. Decide lo que mida la voz.
  Dos estilos llevan su propia cuenta: `video-explicativo` lee a 3,4 por segundo, `hacer.py --dura 78` (unas 265
  palabras); `video-el-diff`, a 180 por minuto, `largo.py 1.25` (unas 225).
- **Se comprueba antes de entregar**, con el video terminado y su portada puesta:

  ```
  python -I -B -X utf8 <base>/scripts/monetizar.py out/<video>.mp4
  ```

  Si sale con ✗, dice cuánto dura y qué cambiar: arréglalo y vuelve a correrlo; no lo entregues así. Sobre la voz
  (`monetizar.py <voz.wav>`) avisa antes de renderizar. Al entregar, di cuánto dura.

  Un estilo con `hacer.py` lo hace solo: `"monetizar": true` en su archivo de datos y `monetizar.comprobar(…)` en el script.

Con `clips` son de 9 a 12 clips de 8 s, como abajo: di al usuario cuántos y cuánto cuestan antes de pedirlos. Ahí no se
corre `monetizar.py`.

## La versión larga, con capítulos

Para YouTube, el estilo que la ofrezca: de 8 a 12 minutos (unas 1,300 a 1,950 palabras), en capítulos de uno a dos
minutos. `capitulos.py` lleva esas cuentas y deja `capitulos.txt` para la descripción: el primero en 0:00, tres o más y de
diez segundos o más cada uno, que es lo que pide YouTube. Se dibuja por partes de un minuto (`partes.dibujar`, y
`rematar(…, por_partes=True)` en su `final.py`): si se corta, sigue en la que faltaba.

## Estilos con clips de Flow (`clips: true` en la card)

Las que se arman con clips de Flow (`clips: true` en la card, como `novela-clips`): todo el video son clips de 8 s de `generar_video`,
así que la duración se reparte entre ellos. `Duración: 45 s` son seis clips de 8 s y el último se recorta al final del
montaje (45 − 5 × 8 = 5 s del sexto). Cada clip dura ~20 palabras por personaje que habla; el guion se corta o se alarga
para que la suma dé la duración pedida. El tope práctico lo pone el presupuesto de créditos (`FLOW.md`): dilo al usuario
cuántos clips son y cuánto cuestan antes de pedirlos.

## Estilos sin clips (`clips` ausente o `false`)

La duración es la del video terminado; nunca se generan clips de Flow para llegar a ella. Cada estilo la aterriza a su
manera:

- **Con voz narrada** (`video-crimen`, `video-politica`, `video-top`, `video-reddit`,
  `reel-collage`, `video-documental`, `datos-animados`): la voz manda. El guion se escribe para que leído dure lo pedido (~3 palabras por
  segundo) y el montaje ajusta con el audio real: si la voz sale más corta o más larga, se acomoda el ritmo de las escenas,
  no se estira ni se rellena con material ajeno.
- **`video-el-diff`**: los minutos de la línea los pasa `scripts/largo.py` a palabras (180 por minuto) y el guion se mide
  contra eso (`ESTILO.md`).
- **`video-explicativo`**: los segundos de la línea van a `hacer.py --dura`, que los cuenta antes de pedir la voz.

Si tu skill no menciona la línea `Duración:`, la duración pedida es solo la meta del video terminado: no inventes clips,
no repitas escenas para alargar y no añadas relleno para llegar exacto.
