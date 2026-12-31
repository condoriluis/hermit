---
name: video-propio
description: Hace un video profesional con las fotos y los videos del usuario (viajes, familia, eventos, producto, deporte), vertical (TikTok, Reels, Shorts) u horizontal (YouTube). El agente mira el material, elige qué va y en qué orden, y lo monta en uno de cinco temas, cada uno con su letra, sus marcos, sus transiciones, su ritmo y su música. Como recap o como historia de 65 a 90 segundos, con títulos o narrada, y conservando el sonido de los clips que valga la pena. Úsala cuando alguien sube sus fotos o videos y pide un video con ellos.
---

# Video con tu material

Todo el material es del usuario: sus fotos y sus videos. Tú escribes **un archivo** (`plan.json`: qué va, en qué
orden, con qué título, y qué hay que mirar en cada foto) y corres **un comando** (`hacer.py`), que prepara el material,
compone cada escena, escribe la música, renderiza, mide y deja la hoja para mirar. **No escribas código ni abras
`plantilla/` ni `components/`**: los encuadres, los marcos, los títulos y las transiciones los pone el tema; lo tuyo es
elegir, ordenar y titular.

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Lee su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md) y [`PORTADA.md`](../video-base/PORTADA.md) antes de
empezar. Si el video lleva voz narrada, también [`VOZ.md`](../video-base/VOZ.md); con la línea `Serie:`,
[`SERIES.md`](../video-base/SERIES.md): dice qué contar con su material, no de dónde sacar otro. Los scripts van con
`python -I -B -X utf8` desde la raíz del proyecto (la carpeta de la línea `Carpeta:`).

Cuando te pidan un cambio en un video ya hecho, lee antes [`CONVERSAR.md`](../video-base/CONVERSAR.md).

## Lo que no se negocia

- **Solo material del usuario.** Nada de stock, nada generado, nada de internet: el video es suyo. Si falta material
  para lo que pidió, se lo dices; no se rellena con lo de otros.
- **No inventes nada.** Ni qué pasó, ni nombres, ni lugares, ni fechas. Lo que el usuario contó va, con sus palabras, en
  `fuentes/contado.md`, y `hacer.py` no deja pasar un número, un mes, un nombre propio, una cita o una afirmación («boda»,
  «campeones», «el mejor») que no esté ahí. Sin nada contado, títulos neutros de lo que se ve («La mesa», «Más cerca»), o
  ninguno. `hacer.py` lee palabras, no intenciones: lo demás lo cuidas tú.
- **Mira cada archivo antes de usarlo.** Las fotos las ves directo (llegan como imagen); de cada video sacas fotogramas con
  `marcos.py` y eliges por lo que se ve. Si un archivo no se puede leer, se lo dices.
- **Los derechos son suyos**, pero dilo al entregar: si el material trae caras o música de terceros, que lo sepa.
- **No se publica nada.**
- Sin `Carpeta:` en el mensaje, `propio-<tema>` en el directorio actual.

## Los archivos que llegan

- Las **fotos** adjuntas llegan como bloques de imagen (las ves) y con su ruta en una línea `Imagen adjunta: <ruta>`.
- Los **videos y demás archivos** llegan como su ruta entre comillas en el texto.
- Copia todo a `fuentes/` del proyecto antes de empezar (`os.link` o copia; una foto puede pesar). En `plan.json` se
  referencia con su ruta relativa al proyecto (`fuentes/playa.jpg`). No pidas los archivos otra vez.

## Revisar el material

- **Fotos**: elige por lo que cuentan, no por el orden en que llegaron: una que diga dónde, las de lo que pasó, los
  detalles, y la mejor de todas para abrir. De dos casi iguales va una. Con **pocas** (unas 5), la misma foto da varios
  planos: general, medio y detalle. Con **muchas** (60), quédate con las 12 a 20 mejores; `plan.md` lista las que se
  quedaron fuera: díselo al usuario.
- De cada foto que uses, apunta dos cosas para `plan.json`: el **`foco`** (el punto que hay que mirar) y, si hay una
  **cara** o un objeto que no se puede cortar, **`cuida`** (su caja). Con eso se encuadra, y nada escrito le cae encima.
- **Videos**: no los "ves" enteros; sacas sus momentos. Por cada video, en un solo mensaje:
  `python -I -B -X utf8 <skill>/scripts/marcos.py fuentes/<video> revision/marcos-<nombre>.jpg --cada 2 --max 12`
  (ajusta `--cada` al largo: clips cortos cada 1 s). La hoja sale en 4 columnas con el segundo de cada cuadro; mira
  `revision/marcos-<nombre>.jpg` una vez y elige los tramos (`desde`/`hasta` en segundos). De un mismo video pueden
  salir varios tramos.
- **El sonido de los videos**: por omisión no suena. Si en el tramo hay algo que vale (una risa, el mar, alguien que dice
  algo), ponlo con `sonido`. No lo oyes: lo sabes porque el usuario lo dijo o porque se ve; si dudas, pregúntaselo.

## El tema

`tema` y `luz` son obligatorios en un proyecto nuevo. Si el usuario no dijo cuál, **elígelo por el material, sin parar a
preguntar, y dilo en la respuesta** con el porqué. Un tema es una manera de editar, no una paleta:

| `tema`     | Para                                | Cómo se ve                                                        | Cómo cambia                   | Ritmo                        |
| ---------- | ----------------------------------- | ----------------------------------------------------------------- | ----------------------------- | ---------------------------- |
| `viaje`    | lugares, caminos, paisajes          | postales sueltas sobre un mapa, con la ruta que avanza            | barridos de cámara            | medio, planos abiertos       |
| `familia`  | casa, niños, reuniones, recuerdos   | un álbum: papel, cinta, esquinas y la luz de una ventana          | la página se pasa, se disuelve | tranquilo                    |
| `evento`   | bodas, fiestas, ceremonias          | paneles altos y arcos con filete de oro, títulos centrados        | se abre como una cortina      | elegante, planos largos      |
| `producto` | un objeto, algo que se vende, oficio | losetas a sangre, rejilla y una lupa sobre el detalle             | una placa de color que pasa   | preciso, muchos detalles     |
| `deporte`  | partidos, entrenos, juego           | la pantalla cortada en diagonal, títulos inclinados con marcador  | tajos y golpes                | rápido, cortes dentro del plano |

`luz` (`dia`, `tarde` o `noche`) son los colores y la iluminación: la que se parezca a las fotos. `hacer.py` avisa si el video de al lado
ya lleva el mismo tema con la misma luz, o el mismo orden: cámbialo, salvo que el usuario lo pidiera o sea una serie
(`"aspecto_fijo": true`).

## plan.json

```json
{
  "tema": "viaje",
  "luz": "tarde",
  "titulo": "Ni una foto nuestra",
  "subtitulo": "Tres días en el valle",
  "escenas": [
    { "tipo": "foto", "archivo": "fuentes/barca.jpg", "foco": [0.43, 0.57], "cuida": [0.12, 0.51, 0.62, 0.13] },
    { "tipo": "video", "archivo": "fuentes/orilla.mp4", "desde": 0.4, "hasta": 5.8, "sonido": true, "titulo": "Nos sentamos a oír el agua" },
    { "tipo": "collage", "titulo": "Esa noche, sopa", "fotos": [
      { "archivo": "fuentes/sopa.jpg", "foco": [0.5, 0.5], "pie": "la sopa" },
      { "archivo": "fuentes/mesa.jpg", "foco": [0.5, 0.5] }
    ] }
  ],
  "cierre": { "titulo": "Habrá que volver", "fotos": ["fuentes/barca.jpg"] }
}
```

`hacer.py` genera también `plan.md`, el plan en lectura para el usuario; no lo escribas tú.

- **`titulo` y `subtitulo`** del plan van en la primera escena, desde el primer cuadro, y cada tema abre a su manera (la postal
  cae en el mapa, el arco se abre, los cortes chocan): abre con una sola foto o un clip,
  **la mejor imagen**. Sin `titulo` va una palabra neutra del tema.
- **`foto`**: `foco` `[x, y]` de 0 a 1 (obligatorio) y `cuida` `[x, y, ancho, alto]` si hay cara u objeto. Una foto sola puede
  salir en varios tamaños. `planos` los pide a mano: `["detalle", "medio", "general"]`, de uno a cuatro. Para volver a una foto
  más adelante, otro `foco` u otros `planos`.
- **`video`**: `desde` y `hasta` en segundos del archivo; de 2 a 6 s suele ir bien. `foco` y `cuida` también valen.
  `sonido`: `true` lo deja sonar (el ambiente, una risa); `{ "habla": true }` si alguien dice algo (la música baja más, y
  salen sus subtítulos); `{ "volumen": 0.8 }`. Entra y sale suave, a un nivel parejo, y la música le hace sitio.
- **`collage`**: de 2 a 4 `fotos` que cuenten **lo mismo** (una comida, un grupo, un lugar), con `pie` opcional. Nunca de
  primera.
- **`titulo`/`subtitulo`** de una escena: de 2 a 6 palabras. Los renglones se parten por el sentido; si no entra sin tapar lo
  que se cuida, `hacer.py` lo dice. No todas llevan: una imagen que se explica sola va sin nada.
- **`segundos`** (0,9 a 15): déjalo sin poner. El tema da a cada escena lo que se tarda en verla y leerla, no todas igual,
  y cada corte cae sobre un golpe de la música. Ponlo solo si el usuario pide más o menos tiempo en algo.
- **`paso`**: `true` o `false` obliga o quita la transición del tema al entrar. Sin él, va donde el video cambia de cosa, y
  entre dos con efecto hay una callada.
- **`planta`**: la composición, por su nombre (sale en `plan.md`), si la que tocó no convence al mirarla.
- **`cierre`**: `titulo`, `subtitulo`, una o tres `fotos` que ya salieron y `segundos` (3 a 8). Sin él, una palabra neutra del
  tema sobre la imagen con que abrió; `false` lo quita.
- **`idioma`**: `en` si el video va en inglés: cambia las palabras que pone el tema.
- **`acento`**: otro color para el tema, en `#RRGGBB`, si el usuario tiene el suyo.
- **`musica`**: sin ella, **el tema escribe la suya**, del largo exacto, con su apertura, su subida y su final, y no se repite:
  otra para cada proyecto. La canción del usuario va con su ruta (si es más corta que el video, vuelve a empezar), y
  `false` es sin música, solo si lo pide. `musica_volumen`, de 0 a 1.
- **`sfx`**: `false` quita los efectos. Suenan en algunas transiciones y al caer las fotos de un collage.

Las claves de escena son esas y las de la historia: lo que sobre, lo dice.

## Recap o historia

- **Recap** (por omisión): lo mejor, con títulos cortos. Con unas 12 escenas dura entre 30 y 50 segundos.
  `Duración:` del mensaje es la meta: se llega con más o con menos escenas (cada una dura de 2 a 5 s según el tema), no
  alargándolas ni repitiendo. `hacer.py --revisa` dice cuánto va a durar.
- **Historia** (`"version": "historia"`): cuando el usuario pide contar algo, o su mensaje trae «Para monetizar». Dura
  **de 65 a 90 segundos** o `hacer.py` no sigue. Cada escena lleva su `parte`: `gancho` (lo que da ganas de quedarse, dicho en la
  primera), `desarrollo` y `cierre` (lo que responde al gancho). Pide 14 a 18 escenas.
  - **Solo con lo que el usuario contó.** Si `fuentes/contado.md` no alcanza (qué pasó, dónde, quiénes, qué fue lo mejor),
    **pregúntaselo** en un solo mensaje y para ahí. Si no quiere contar, haz un recap.
  - **Con títulos** (sin voz): al menos 6 de cada 10 escenas dicen algo, y leídos en orden se entiende la historia.
  - **Narrada**: la voz manda (abajo).

## La voz

La mayoría de los videos van **sin narración**: los títulos cuentan. Solo si el mensaje trae la línea `Voz:` sigue
[`VOZ.md`](../video-base/VOZ.md): escribe `guion.md` (lo que se narra, en el orden del video y solo con lo contado), genera o
recibe la voz en `fuentes/voz.wav` y ponla en `plan.json` con `voz`. Cada escena, menos la primera, lleva en **`palabra`** la
palabra de la narración (o dos o tres seguidas) en que entra: así lo que se nombra está en pantalla cuando se nombra. `vez` dice cuál, si se
repite. La duración de cada escena sale de ahí. `voz_desde` es en qué segundo arranca, y `voz_volumen`, su nivel.

**Los subtítulos los pone `hacer.py`**: mide las palabras (el Whisper de Hermit, una vez por archivo) y salen dentro del
video, con la letra del tema, por encima de los botones de la red. Callan en el cierre. `"subtitulos": false` los quita, si
el usuario lo pide. **No corras `subtitulos.py` sobre `final.mp4`**: quedarían dos capas de texto.

## En el Editor

El usuario cambia, sin ti, las palabras, el lugar y el tramo de cada título, subtítulo, pie y línea de voz; pone otra foto u
otro clip donde va uno (`material`; regla 5 de [`MATERIAL.md`](../video-base/MATERIAL.md)); y mueve el volumen de la música, de la
voz, del sonido de cada clip y de cada efecto, que van en pistas separadas. Se guarda en `public/edicion.json`, y `final.py`
lo renderiza. **No edites ese archivo ni lo borres**: si vuelves a correr `hacer.py`, sus cambios siguen en lo que no tocaste
en `plan.json`. Tú, para cambiar las fotos y su orden, `plan.json`.

## Pasos

1. **El proyecto.** `python -I -B -X utf8 <skill>/scripts/nuevo.py <carpeta> --horizontal` si el mensaje trae
   `Formato: horizontal` (sin ella, vertical). Copia ahí los archivos adjuntos a `fuentes/`. Si no hay ningún archivo
   adjunto, pídelos y para: sin material no hay video.
2. **Revisar.** De cada video, `marcos.py` a `revision/marcos-*.jpg` y mira las hojas (en un solo mensaje). Escribe en
   `fuentes/contado.md` lo que el usuario contó, tal cual. Listo cuando sabes qué cuenta cada foto, su `foco` y su `cuida`.
3. **La edición.** Escribe `plan.json` con Write. Si el usuario pidió un orden, respétalo. Luego
   `python -I -B -X utf8 <skill>/scripts/hacer.py --revisa`: **si dice ✗**, arréglalo y vuelve a lanzarlo; lee sus avisos.
   Antes del render, mira unos cuadros: `hacer.py --arma` lo prepara todo sin dibujar el video, y
   `node <skill>/scripts/cuadros.cjs revision/cuadros --t=1,6,14 --escala=0.5` dibuja esos segundos. Cuando estén bien,
   `python -I -B -X utf8 <skill>/scripts/hacer.py` **en segundo plano** y termina tu mensaje: te avisa.
4. **Mirar.** Abre `revision/hoja.png` (un cuadro por 1,5 s) y responde, una por una: ¿el primer cuadro invita y dice de qué
   va? ¿Alguna cara cortada o tapada? ¿Se lee todo en un teléfono? ¿Hay un hueco vacío, o dos escenas seguidas que se ven
   iguales? ¿El detalle enseña algo, o es un acercamiento a nada? ¿El final cierra? Corrige `plan.json` (`foco`, `cuida`,
   `planos`, `planta`, el orden) todo en una vuelta y relanza `hacer.py`: lo preparado no se rehace.
5. **Portada.** Como en [`PORTADA.md`](../video-base/PORTADA.md), generada con lo que diga la línea `Imágenes:` (Flow, Gemini
   o ChatGPT: [`FLOW.md`](../video-base/FLOW.md)); sin cuenta con qué generarla, `node <base>/scripts/portada_sin_ia.mjs out/final.mp4 portada.png --titulo "<título>" --fuente
   <base>/assets/fonts/ArchivoBlack-Regular.ttf --color "#fffaf0"` (y `--horizontal` en horizontal). Mírala en chico
   y luego `node <base>/scripts/portada.mjs out/final.mp4 portada.png` solo en vertical. Si no la haces, `hacer.py`
   ya estampó la de respaldo (el cuadro del video con el título del primer momento): revisa `portada.png` y, si la
   de IA sale mejor, la reemplaza y se vuelve a estampar.
6. **Entrega.** La ruta de `out/final.mp4`, cuánto dura, qué tema elegiste y por qué, qué material usaste y **cuál se quedó
   fuera** (`plan.md`), y que el audio se comprobó por cifras: no lo escuchaste. Si quiere otro orden, otro tema o quitar
   algo, es editar `plan.json` y relanzar `hacer.py`.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Lo común a todos los estilos
está en [`FORMATO.md`](../video-base/FORMATO.md).

- **`Formato: vertical`** (1080×1920, TikTok, Reels y Shorts): los textos quedan fuera de lo que tapan los botones de la red;
  ahí abajo hay imagen o el papel del tema, nunca letras. Lleva la portada de primer fotograma.
- **`Formato: horizontal`** (1920×1080, YouTube): cada tema tiene ahí otras composiciones, pensadas para lo ancho. Una foto
  vertical va en su marco o en su panel, junto al título o a otra; no se estira ni lleva fondo borroso. La portada no va
  dentro del video: `portada.png` es la miniatura (1280×720) según [`PORTADA.md`](../video-base/PORTADA.md), y no se corre
  `portada.mjs`.

## Un proyecto de antes, sin `tema`

Si `plan.json` ya existe y no trae `tema`, el video es del estilo de antes y **sigue igual**: `intro` y `cierre` en tarjetas,
`segundos` en cada escena, `mov` en las fotos (`acercar`, `alejar`, `izquierda`, `derecha`, `arriba`, `abajo`), `acento`, `voz_desde` y el
collage de siempre. Cambia solo lo que pidan. Para pasarlo a un tema, dilo antes: el video se verá distinto. Se quitan `intro`
y `mov`, y se añaden `tema`, `luz` y el `foco` de cada foto.
