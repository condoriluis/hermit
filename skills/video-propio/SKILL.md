---
name: video-propio
description: Hace un video profesional con las fotos y los videos del usuario (viajes, eventos, familia, producto, cualquier tema), vertical (TikTok, Reels, Shorts) u horizontal (YouTube). El agente revisa el material adjunto, elige qué va y en qué orden, y lo monta como un recap animado — collage de fotos en marcos, paneos en las imágenes, clips recortados, títulos cinéticos palabra a palabra y música de fondo. Si el usuario pide narración, la voz se genera y el video lleva sus subtítulos. Úsala cuando alguien sube sus fotos o videos y pide un video con ellos.
---

# Video con tu material

Todo el material es del usuario: sus fotos y sus videos. Tú escribes **un archivo** (`plan.json`: qué va, en qué
orden, cuánto dura cada momento y qué título lleva) y corres **un comando** (`hacer.py`), que prepara el material,
prepara el sonido, renderiza, mide y deja la hoja para mirar. **No escribas código ni abras `plantilla/` ni
`components/`**: el collage, los paneos, los títulos, los fundidos y las tarjetas los pone la plantilla; lo tuyo es
la edición.

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Lee su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md) y [`PORTADA.md`](../video-base/PORTADA.md) antes de
empezar. Si el video lleva voz narrada, también [`VOZ.md`](../video-base/VOZ.md); con la línea `Serie:`,
[`SERIES.md`](../video-base/SERIES.md): dice qué contar con su material, no de dónde sacar otro. Los scripts van con
`python -I -B -X utf8` desde la raíz del proyecto (la carpeta de la línea `Carpeta:`).

Cuando te pidan un cambio en un video ya hecho, lee antes [`CONVERSAR.md`](../video-base/CONVERSAR.md).

## Lo que no se negocia

- **Solo material del usuario.** Nada de stock, nada generado, nada de internet: el video es suyo. Si falta material
  para lo que pidió, se lo dices; no se rellena con lo de otros.
- **No inventes lo que hay en los archivos.** Las fotos las ves directo (llegan como imagen); de cada video sacas
  fotogramas con `marcos.py` y eliges por lo que se ve. Si un archivo no se puede leer, se lo dices.
- **Los derechos son suyos**, pero dilo al entregar: si el material trae caras o música de terceros, que lo sepa.
- **No se publica nada.**
- Sin `Carpeta:` en el mensaje, `propio-<tema>` en el directorio actual.

## Los archivos que llegan

- Las **fotos** adjuntas llegan como bloques de imagen (las ves) y con su ruta en una línea `Imagen adjunta: <ruta>`.
- Los **videos y demás archivos** llegan como su ruta entre comillas en el texto.
- Copia todo a `fuentes/` del proyecto antes de empezar (`os.link` o copia; una foto puede pesar). En `plan.json` se
  referencia con su ruta relativa al proyecto (`fuentes/playa.jpg`). No pidas los archivos otra vez.

## Revisar el material

- **Fotos**: ya las ves. Elige las que mejor cuentan lo que pidió, de sobra: el montaje usa de 6 a 20 en un video
  normal; si mandó 60, quédate con las mejores y dilo.
- **Videos**: no los "ves" enteros; sacas sus momentos. Por cada video, en un solo mensaje:
  `python -I -B -X utf8 <skill>/scripts/marcos.py fuentes/<video> revision/marcos-<nombre>.jpg --cada 2 --max 12`
  (ajusta `--cada` al largo: clips cortos cada 1 s). La hoja sale en 4 columnas con el segundo de cada cuadro; mira
  `revision/marcos-<nombre>.jpg` una vez y elige los tramos (`desde`/`hasta` en segundos). De un mismo video pueden
  salir varios tramos.
- **Audio de los videos**: se ignora. El sonido del video final es la música y, si la hay, la voz.

## plan.json

```json
{
  "titulo": "Mi viaje a Cartagena",
  "intro":    { "titulo": "5 días en Cartagena", "subtitulo": "diciembre 2025", "kicker": "un video", "segundos": 2.4 },
  "cierre":   { "titulo": "Gracias por ver", "subtitulo": "sígueme para más", "segundos": 2.6 },
  "musica": "mi-cancion.mp3",
  "acento": "#8ef0c8",
  "voz": "fuentes/voz.wav",
  "voz_desde": 0.0,
  "escenas": [
    { "tipo": "foto",   "archivo": "fuentes/llegada.jpg", "segundos": 3.2, "titulo": "Día 1 · Llegada", "mov": "acercar" },
    { "tipo": "video",  "archivo": "fuentes/playa.mp4", "desde": 12.0, "hasta": 18.5, "titulo": "La playa" },
    { "tipo": "collage","segundos": 4.0, "titulo": "La comida", "fotos": [
        { "archivo": "fuentes/arepa.jpg", "pie": "arepas" },
        { "archivo": "fuentes/pescado.jpg", "pie": "fresco" },
        { "archivo": "fuentes/postre.jpg" }
    ]}
  ]
}
```

`hacer.py` genera también `plan.md` — el plan en lectura para que el usuario lo revise en el estudio; no lo escribas
tú, se rehace solo en cada corrida (y con `--revisa`).

- **`escenas`**: el orden del video. `intro` y `cierre` son tarjetas opcionales (sin ellas, el video abre y cierra
  directo con el material).
- **`foto`**: `segundos` de 0,8 a 15; `titulo` y `subtitulo` opcionales (el título entra palabra a palabra).
  `mov`: `acercar` (por omisión si no pones), `alejar`, `izquierda`, `derecha`, `arriba`, `abajo` — el paneo; cámbialo
  entre escenas seguidas para que no se repita el mismo.
- **`video`**: `desde`/`hasta` en segundos dentro del archivo (lo que enseñó `marcos.py`). Dura lo que el tramo;
  de 2 a 6 s suele ir bien, tramos más largos si el momento lo pide.
- **`collage`**: de 2 a 4 `fotos` (con `pie` opcional, una palabra o corta); `segundos` de 1,5 a 12. Es el golpe de
  efecto del estilo: úsalo en los momentos de grupo (comida, familia, amigos, lugares).
- **El ritmo manda**: un plano cada 2–5 s; el video se siente recap si cambia seguido, no si cada foto dura 8 s.
  `Duración:` del mensaje es la meta del video terminado: ajusta los `segundos` y elige tramos para acercarte; no
  repitas escenas para alargar ni rellenes.
- **Títulos**: cortos, de 2 a 6 palabras, como subtítulos de foto familiar — lugar, día, qué se hace. Nada de
  frases largas: lo que no cabe en dos líneas no va.
- **`acento`**: el color del marcador de la última palabra de cada título, el filete de las tarjetas y la barra de
  avance — en `#RRGGBB`. Sin él, menta `#8ef0c8`. Elige uno que lea bien sobre el material (amarillo `#ffd23f`,
  naranja `#ff7a3d`, rosa `#ff5da2`…) y que combine con la portada (su color de texto, abajo).
- **`musica`**: la canción del usuario, ruta del proyecto o archivo de `public/assets/music/` — si el mensaje
  adjunta un audio o pide una canción, va aquí. **Sin ella, el video lleva una música sintetizada del largo
  exacto** (92 BPM, con batería: es la que marca el ritmo de los cortes). **`false`** es «sin música» a
  propósito: no hay cama, solo voz y efectos — úsalo solo si el usuario lo pide.
- **`musica_volumen`**: 0 a 1, el volumen de la música de fondo (0,85 por omisión; con voz narrada baja a 0,35 y
  la música se hunde bajo la narración midiéndola de verdad — suena en las pausas, no encima). Sube o baja
  según lo que pida el usuario o lo que pida el material.
- **`voz_volumen`**: 0 a 1, el volumen de la voz narrada (1 por omisión).
- **`sfx`**: `false` quita los efectos de sonido del kit (whoosh de los cortes, pop del collage, cierre
  cálido). Por omisión suenan **suaves** — si el usuario dice que se oyen ruidos o efectos, baja no es opción:
  pon `false` o pídele al usuario que elija; nunca subas las ganancias a mano en `hacer.py`.
- **`voz`/`voz_desde`**: solo si el mensaje trae `Voz:` y ya está la narración (ver «La voz», abajo).
- **`subtitulos`**: con voz, el video lleva sus subtítulos. `false` los quita: úsalo solo si el usuario lo pide.

## La voz

La mayoría de los videos van **sin narración**: los títulos cuentan. Solo si el mensaje trae la línea `Voz:` (el
usuario eligió mandar su voz o una de AI Studio/Fish/ElevenLabs) sigue [`VOZ.md`](../video-base/VOZ.md): escribe
`guion.md` (lo que se narra, en el orden del video), genera o recibe la voz en `fuentes/voz.wav` y ponla en `plan.json`
con `voz_desde` (segundos donde arranca, 0 por omisión; la intro viene antes, así que suele ser lo que dura la
intro). Si la voz es más larga que el video, recorta el guion; si el video es más largo, el último tramo queda con
música sola.

**Los subtítulos los pone `hacer.py`**: mide las palabras de la voz (el Whisper de Hermit, una vez por archivo de voz) y
la plantilla los dibuja dentro del video, palabra a palabra, en Varela Round y con el `acento` del plan, por encima de la
zona de los títulos. Callan donde empieza la tarjeta de cierre. **No corras `subtitulos.py` sobre `final.mp4`**: los
quemaría en los píxeles y quedarían dos capas de texto. En un video de antes, que los lleva quemados, vuelve a correr
`hacer.py`: sale con los suyos dentro y sin los viejos.

El sonido va **dentro de la composición** — `hacer.py` lo deja en `public/sonido/` como pistas separadas y el
motor en vivo lo oye mientras armas el video (la línea de tiempo las muestra: música, voz y efectos por
separado):

- **La música** suena en loop (como el `-stream_loop` de antes), con sus fundidos de 0,6 s y 1,6 s, y el
  ducking bajo la voz calculado de su envolvente real (umbral, ratio y cola del compresor lateral de antes,
  ventana a ventana). `musica_volumen` es su nivel base.
- **La voz** entra en su `voz_desde` con `voz_volumen`, como pista propia.
- **El kit `sfx/`** del estilo (`deslize` en cada empuje de escena, `pop` cuando cae el collage, `cierre` al
  abrir la tarjeta final — sintetizado por `scripts/synth-sfx.py`, sin regalías) suena en los cortes medidos.
- `terminar.py` solo renderiza y masteriza el audio del render a −14 LUFS; sin sonido a propósito
  (`musica:false`, `sfx:false` y sin voz) el video lleva pista muda y la comprobación lo acepta.

**En el Editor** el usuario cambia, sin ti, las palabras y el tramo de cada título, subtítulo y pie de foto, de las tarjetas
de apertura y cierre, y de cada línea de la voz. Se guarda en `public/edicion.json` (`capas`), la plantilla lo dibuja y
`final.py` lo renderiza; lo que no cabe baja de letra hasta el 70 % y, si ni así, se recorta y se avisa. **No edites ese
archivo ni lo borres**: si vuelves a correr `hacer.py`, sus cambios siguen en los textos que no tocaste en `plan.json`, y
el de un texto que ya es otro (o que cambió de tiempo) deja de aplicarse. También puede poner otra foto u otro clip donde
va uno (`material`; regla 5 de [`MATERIAL.md`](../video-base/MATERIAL.md)). Tú, para cambiar las fotos, los videos y su orden,
`plan.json`.

**El ritmo manda también en los cortes**: `batidos.py` detecta los golpes de la música (tempo por
autocorrelación + fase, 60–200 BPM) y cada frontera entre escenas se acerca al golpe más cercano sin pasarse de
0,30 s ni salirse de la duración permitida de cada tipo. Si la música no tiene pulso claro (o no hay), los cortes
quedan como los marcó el plan. No hay que pedirlo: pasa solo en cada `hacer.py`.

## Pasos

1. **El proyecto.** `python -I -B -X utf8 <skill>/scripts/nuevo.py <carpeta> --horizontal` si el mensaje trae
   `Formato: horizontal` (sin ella, vertical). Copia ahí los archivos adjuntos a `fuentes/`. Si no hay ningún archivo
   adjunto, pídelos y para: sin material no hay video.
2. **Revisar.** Las fotos ya las viste; de cada video, `marcos.py` a `revision/marcos-*.jpg` y mira las hojas (en un
   solo mensaje, una por video). Listo cuando sabes qué foto y qué tramo de cada video cuenta lo pedido.
3. **La edición.** Escribe `plan.json` con Write, en la raíz del proyecto. Si el usuario pidió un orden concreto
   (por nombre de archivo o por lo que dijo), respétalo; si no, propón el orden que mejor cuenta y díselo al entregar
   (puede pedir cambios: se edita `plan.json` y se vuelve a correr `hacer.py`, lo preparado no se rehace). Luego
   `python -I -B -X utf8 <skill>/scripts/hacer.py --revisa`: **si dice ✗**, arréglalo con Edit y vuelve a lanzarlo;
   cuando diga ✓, `python -I -B -X utf8 <skill>/scripts/hacer.py` **en segundo plano** y termina tu mensaje: te avisa.
4. **Mirar.** Cuando termine, abre `revision/hoja.png` (un cuadro por 1,5 s): cada foto o video debe verse en su
   momento, los títulos se leen y el collage no se sale del cuadro. Si algo no cuadra, corrige `plan.json` (otro
   `mov`, otro tramo, quitar una foto) y relanza `hacer.py`. Otro render solo por eso, todo en una vuelta.
5. **Portada.** Como en [`PORTADA.md`](../video-base/PORTADA.md), generada con lo que diga la línea `Imágenes:` (Flow, Gemini
   o ChatGPT: [`FLOW.md`](../video-base/FLOW.md)); sin cuenta con qué generarla, `node <base>/scripts/portada_sin_ia.mjs out/final.mp4 portada.png --titulo "<título>" --fuente
   <base>/assets/fonts/ArchivoBlack-Regular.ttf --color "#8ef0c8"` (y `--horizontal` en horizontal). Mírala en chico
   y luego `node <base>/scripts/portada.mjs out/final.mp4 portada.png` solo en vertical. Si no la haces, `hacer.py`
   ya estampó la de respaldo (el cuadro del video con el título del primer momento): revisa `portada.png` y, si la
   de IA sale mejor, la reemplaza y se vuelve a estampar.
6. **Entrega.** La ruta de `out/final.mp4`, cuánto dura, qué material usaste (cuántas fotos y tramos de cada video)
   y que el audio se comprobó por cifras (el monitor en vivo ya lo dejó oír, pero no lo escuchaste entero). Si el
   usuario quiere otro orden o quitar algo, es editar `plan.json` y relanzar `hacer.py`.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Lo común a todos los estilos
está en [`FORMATO.md`](../video-base/FORMATO.md).

- **`Formato: vertical`** (1080×1920, TikTok, Reels y Shorts): los títulos van en el tercio bajo, sobre la zona que
  tapan los botones con margen; el collage se arma en la caja central. Lleva la portada de primer fotograma.
- **`Formato: horizontal`** (1920×1080, YouTube): el mismo montaje a lo ancho — fotos y clips a pantalla completa,
  el collage en una fila suelta, los títulos en el tercio bajo. La portada no va dentro del video: `portada.png` es
  la miniatura de YouTube (1280×720) según [`PORTADA.md`](../video-base/PORTADA.md), y no se corre `portada.mjs`.
