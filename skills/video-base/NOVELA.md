# El video de clips: el proceso común

Los estilos que se arman con clips de Flow —`novela-clips` y cualquier otro con `clips: true`— se hacen igual: historia, guion en
tabla, personajes y lugares con Nano Banana, el primer cuadro de cada escena, los clips de 8 s con Veo en Google
Flow y `unir.py`, que los une, los compara con el guion y los subtitula. Lo que cambia de un estilo a otro es el
reparto y el mundo: eso va en la `SKILL.md` de cada uno, y en `novela-clips`, en el archivo del elenco elegido
(`elencos/`): donde aquí dice «la `SKILL.md`» del estilo, es ese. El proceso es este.

Lee además [`LEEME.md`](LEEME.md) (los errores ya vistos), [`FORMATO.md`](FORMATO.md),
[`FLOW.md`](FLOW.md) (las herramientas `generar_imagen` y `generar_video`, lo que gastan y qué hacer si fallan) y
[`PORTADA.md`](PORTADA.md) antes de empezar.

## Lo que no se negocia

- **Gasta créditos de Flow del usuario.** Antes de pedir los clips, dile cuántos son, el modelo y el total
  (ejemplo: 10 clips en Veo 3.1 - Lite, 100 créditos). Las imágenes (hojas, lugares, cuadros) no gastan. Hermit
  pide la autorización antes del primer clip: si la herramienta dice que espera permiso, pídeselo y espera con
  `estado_flow`.
- **Ningún personaje ni historia de otro canal.** Los ejemplos se miden, no se copian: elenco, nombres y tramas
  son nuevos. Lo que cada estilo prohíbe de su reparto va en su `SKILL.md`.
- **Sin texto en lo generado.** Ni letreros, ni subtítulos, ni marcas de agua en los cuadros o los clips. Los
  subtítulos los pone `unir.py`. La única excepción es un signo que sea parte del cuerpo de un personaje, si el estilo se
  lo da (el de la frente en el elenco `herramientas`): viene de su hoja y es el mismo en todos los clips.
- El proyecto va en la ruta completa de la línea `Carpeta:` del mensaje, tal cual (el estudio de Hermit la busca
  ahí). Sin la línea, `<estilo>-<tema>`.

## Hablan ellos, sin narrador

Cada clip son 8 s de uno o dos personajes diciéndose algo. **Un clip tiene un solo hablante**, en todo estilo de
clips: si el guion necesita que respondan los dos, van en clips seguidos (el que calla escucha, sin línea). Con dos
que hablan en el mismo clip, Veo reparte mal quién dice qué —la voz de uno y la boca del otro—. Veo genera las
voces con la boca a tiempo, y las voces son las que dice el guion para cada personaje; cómo se le dice quién habla
está en «Quién habla en el clip», abajo. **El audio del clip es solo la línea dicha**: ni risas, ni suspiros,
ni gritos, ni golpes de voz, ni ningún sonido que el guion no escriba — si la escena necesita un llanto o un grito,
va en la línea («¡No me abandones!»), no como sonido suelto. La cámara casi no se mueve: plano medio o entero, dos o tres
personajes, un lugar por escena; lo que se mueve es la cara y las manos, que es lo que Veo hace bien. El primer
segundo ya es el conflicto, sin presentación, y el último clip deja la pregunta abierta: el video acaba ahí, en
«Parte N».

## Que parezca montado

Vale para las novelas nuevas; una que ya se empezó sigue como estaba. Se decide en el guion y en los cuadros, que no gastan.

- **Abre a mitad del gesto.** El primer cuadro ya tiene el papel roto o la mano en la puerta, no a dos que se miran. Sin fundido
  de entrada ni plano vacío.
- **Cada corte tiene un motivo:** responde otro, cambia el lugar, aparece un objeto o la línea pesa más. Las líneas no miden todas
  lo mismo: la del golpe es la más corta.
- **El plano, en su columna del guion:** `entero` al llegar a un lugar (nunca en la escena 1), `medio` para hablar, `primer plano`
  en la frase que cambia la historia, `detalle` para el objeto que se descubre, `reacción` para quien escucha.
- **Lo que se nombra, se ve.** Si la línea dice «esta firma», el papel está en el cuadro de esa escena.
- **Dentro de un lugar no cambian el lado, la luz ni el lente.** Quien está a la izquierda sigue a la izquierda, mirando a la
  derecha, también si el plano se cierra. El pedido de cada cuadro repite de qué lado entra la luz y el lente del lugar, y
  lleva en `referencias` la imagen del lugar. Las cabezas quedan por debajo del 22 % de arriba: ahí van los títulos.
- **Cada clip acaba donde empieza el siguiente.** El pedido del clip cierra la acción: `By the end of the line she is still, mouth
  closed, looking at the man on the left`. El cuadro siguiente empieza con esa mirada, esa postura y ese objeto en esa mano.
- **El final se queda.** Tras la última palabra, la última cara aguanta cerca de un segundo y medio: el `hasta` de ese clip, con
  `trim`, si el clip lo tiene quieto y entero.
- **La música y los golpes** van por debajo de la voz y encima de todas las uniones, con el `banda.py` del estilo que lo tenga.
  Los clips se piden siempre sin música: cortada en cada unión se nota.

### Cortar sin pedir otro clip

Un clip de 8 s entero detrás de otro suena a metrónomo. Con lo que ya hay salen dos planos más, con acciones del MCP `editor`: se
cierra sobre quien habla a mitad de una línea larga, y Veo deja al final de 1 a 2 s de silencio donde se ve a quien escucha. En
`esc-03`, que dice una línea de 6 s con el corte en 3,4:

```json
[
  { "tipo": "duplicate", "clipId": "esc-03", "nuevoId": "esc-03-oye" },
  { "tipo": "duplicate", "clipId": "esc-03", "nuevoId": "esc-03-cerca" },
  { "tipo": "trim", "clipId": "esc-03", "hasta": 3.43 },
  { "tipo": "trim", "clipId": "esc-03-cerca", "desde": 3.4, "hasta": 6.2 },
  { "tipo": "setKeyframes", "clipId": "esc-03-cerca", "keyframes": [{ "t": 0, "escala": 1.3, "x": 0.15, "y": 0 }] },
  { "tipo": "trim", "clipId": "esc-03-oye", "desde": 6.4, "hasta": 7.8 },
  { "tipo": "setVolume", "clipId": "esc-03-oye", "silencio": true },
  { "tipo": "setKeyframes", "clipId": "esc-03-oye", "keyframes": [{ "t": 0, "escala": 1.7, "x": -0.35, "y": 0 }] }
]
```

`x` e `y` mueven el cuadro en partes de su ancho y su alto (a quien está a la izquierda, `x` positiva) y no pasan de
`(escala - 1) / 2`, o se ve el borde. El corte cae entre dos palabras y los bordes se
montan 0,03 s: la que se parte se queda sin subtítulo, y `medir.py` lo avisa. Dos o tres en todo el video: donde la línea es larga y
antes del giro. Más de 1,7 de escala se ve blando. Si en ese final el que escucha se deforma o habla, no lo uses.

Se mira el video entero en una hoja y, en cada unión, los cuadros de antes y de después: ¿alguien salta de lado, cambia la luz o
el objeto de mano?

## Elenco

Los personajes viven en `personajes/`, en la carpeta donde arrancas (la de todos los videos del estilo); en
`novela-clips`, en la del elenco, que dice su `SKILL.md`. Así se usan otra vez en la parte 2 sin rehacerlos. Cada uno lleva su hoja `personajes/<nombre>.jpg` y su renglón en
`personajes/ELENCO.md`: qué representa, **cómo es exactamente** (la regla de cada estilo), su **aspecto** (cómo lo
nombra el prompt, abajo), su voz (la ficha literal en inglés de [`FLOW.md`](FLOW.md), «La voz de cada personaje») y
en qué capítulos sale. Antes de inventar a uno, mira si ya está y conserva su diseño. La ficha describe la voz
(timbre, edad, ritmo, acento), no la actuación: nada de palabras que le pidan a Veo un sonido — ni `laughing`,
`whispering`, `breathy`, `dramatic`, `telenovela intensity` ni parecidas; la emoción la pone la línea, no la voz.

- **El aspecto** es una frase corta en inglés con lo que se ve y nadie más del elenco tiene: su fruta, logo o cabeza,
  si es hombre o mujer, y la prenda o el color que lo distingue (`the pineapple woman in the green dress`). Veo no
  sabe quién es «Rosaura»: solo ve una piña y una manzana en el cuadro.
- **Fichas que no se confunden.** Toda ficha empieza por la edad y el género (`adult male voice`, `adult female
  voice`, `elderly male voice`, `young female voice`) —`comprobar_voz.py` mide por `male`/`female`; sin ella no
  compara— y lleva una palabra de tono (`deep`, `low`, `medium`, `high`) y una de ritmo (`slow`, `measured`, `quick`).
  Al sumar a alguien a `ELENCO.md`, compara su ficha con las de todos: dos del mismo género no comparten la palabra de
  tono, y un hombre y una mujer van a extremos (`deep` frente a `high`), no los dos `medium`.

## Quién habla en el clip

Veo le da la línea a quien mejor parece hablar en el primer cuadro, no a quien dice el guion. En una frutinovela de
prueba, la línea de Rosaura (piña, mujer) la dijo Julián (manzana, hombre): se le movió la boca a él y sonó grave.
Por eso, en el cuadro y en el prompt:

- **Uno habla, los demás callan por escrito.** Cada personaje se nombra por su aspecto (`ELENCO.md`) y su sitio en
  el cuadro (`on the left`, `on the right`, `in the foreground`), nunca por su nombre. Quien habla va delante, más
  cerca y de frente a la cámara; de cada uno que calla se dice `does not speak, keeps mouth closed the whole clip`.
- **La utilería, en la mano de alguien.** El objeto que pasa de un clip a otro (el acta, el teléfono) se dice en qué
  mano está, y sigue en esa mano en el clip siguiente salvo que el guion lo pase.
- **El prompt tiene este orden**: plano y lugar; quién está dónde y qué tiene; lo que hace quien habla; su línea
  con su ficha delante; los que callan; el cierre del estilo.

Ejemplo, el clip 2 de esa prueba (Rosaura habla, Julián escucha con el acta en la mano):

```text
Medium shot in a warm living room. On the right, in the foreground and facing the camera: the pineapple woman in
the green dress. On the left, a step behind: the apple man in the blue shirt, holding a yellowed paper in his right
hand, looking at her.
The pineapple woman in the green dress lowers her eyes and puts her hand on her chest. Only she speaks, with an
adult female voice, high, quick, warm, neutral Latin-American Spanish: "Te lo iba a decir, Julián. Mamá no te tuvo.
Te dejaron en nuestra puerta una noche de lluvia y yo juré callarlo."
The apple man in the blue shirt does not speak, keeps mouth closed the whole clip, and only listens.
static camera, no music, no subtitles, no text on screen, clean dialogue audio only — no laughter, no sighs, no
non-verbal sounds, no ad-libs
```

## Voces: la línea `Voces:` y TTS por personaje

Cada clip suena con el audio que Veo le da, y puede cambiar de voz de una escena a otra. La línea `Voces:` del
mensaje elige el modo (sin ella, `auto`):

- `Voces: veo` — todo con el audio de Veo, como siempre. Aun así corre `comprobar_voz.py` y te avisa qué escenas
  fallaron; no cambia nada a TTS.
- `Voces: tts` — todas las escenas con voces TTS fijas por personaje.
- `Voces: auto` — Veo primero; solo las escenas que no logran su voz tras reintentar pasan a TTS. Es el modo que
  menos créditos gasta y el que mejor suena sin que el usuario configure nada.

**Voces TTS por personaje.** Cuando una escena (o el video entero) va con TTS, las voces se eligen del catálogo de
Hermit (la herramienta MCP `voces` lista AI Studio, Fish Audio y ElevenLabs; `/api/voz/buscar` busca en toda la
biblioteca de Fish Audio): AI Studio con la cuenta de Google, Fish Audio o ElevenLabs con su llave en Opciones → Voz. Se prueba una por una con
`generar_voz` o `/api/voz/probar` antes de fijarla — la ficha de `ELENCO.md` dice el género y el tono, y la voz
elegida tiene que sonar así. En `personajes.json` cada voz va como la nombra su motor: el nombre tal cual en AI
Studio (`Kore`) o con su prefijo en los otros (`fish:<id>`, `elevenlabs:<id>`). Se escribe una vez en el proyecto
y vale para este video y sus partes:

- `voces/personajes.json`: `{ "<personaje>": "<voz>" }` — la voz fija de cada uno.
- `voces/esc-<NN>.json`, una por escena con TTS: `[{ "quien": "<personaje>", "texto": "<su línea>" }, ...]` en el
  orden en que se dicen. Solo las escenas con este archivo suenan con TTS; las demás siguen con el audio de Veo,
  así un video puede mezclar ambos. Con `Voces: tts` se escriben los de **todas** las escenas antes de unir; con
  `auto`, solo los de las que cayeron.

El clip se pide igual que siempre, con su diálogo en el prompt (las bocas se mueven con el audio de Veo); `unir.py`
le cambia la pista de audio por las líneas TTS y los subtítulos salen del guion, con los tiempos reales de cada
línea. La sincronía labial no es exacta: en planos medios no se nota; en un primerísimo plano de cara hablando,
mejor dejar esa escena con el audio de Veo. Si una línea no convence, se regenera su WAV y se vuelve a unir: no
gasta créditos de Flow. Si un motor de voz falla (AI Studio da 403/429 por su cuota del día, por ejemplo), se
prueba otro que esté conectado — Fish Audio y ElevenLabs tienen sus propias llaves y saldos— antes de caer a Veo;
solo si ninguno responde se deja el audio de Veo y se avisa al usuario.

## Las imágenes

Las hojas, los lugares y los cuadros se hacen con lo que diga la línea `Imágenes:` del mensaje: un modelo de Nano
Banana, Gemini o ChatGPT (sin ella, Nano Banana 2.1). Flow anima cualquier cuadro que le des en `primerCuadro`; que
los personajes salgan iguales lo dan las referencias.

**Con ChatGPT**, donde abajo dice `generar_imagen` va Codex, como en [`imagen.md`](../guias/imagen.md), «Con ChatGPT»:
cada referencia con `-i`, recortada a su proporción y guardada con el mismo nombre en `.jpg`. Aquí repetir un cuadro sí
gasta, de la cuota de su plan: di antes cuántas imágenes son. Si no hay cuenta, o la primera hoja y el primer cuadro no
guardan la cara o la ropa, pregunta una vez si las haces con Flow; si dice que sí, todas las demás van con
`generar_imagen` y `pedidoEnElChat: true`.

## El pipeline

1. **Historia.** Un tema del usuario, una idea suya o, si no dio nada, una de las tramas del estilo con un giro
   propio. Si es otra parte de una que ya se hizo, lee su `guion.md` y su `ELENCO.md` y sigue desde su cliffhanger.
   Listo cuando puedes contar la historia en tres frases: el conflicto, el giro y la pregunta con que acaba.
2. **Guion.** En `guion.md` de la carpeta del proyecto: el título, la parte, el elenco de este capítulo y una
   tabla con una fila por escena (`| N | Lugar | Quién sale | Plano | Qué hacen | Qué dicen |`). Cada fila lleva el número, el
   lugar, quién sale, el plano, lo que hacen y lo que dicen, entre comillas y con quién lo dice — frases cortas y sin puntos suspensivos: el audio de Veo falla con
   pausas largas. En cada escena caben unas 20 palabras, de un solo personaje que habla (el otro, si sale, calla), y
   el plano lo pone a él delante.
   La habla tiene que llenar los ~8 s del clip: si las líneas son más cortas, el montaje corta la escena y el
   video queda más corto que lo pedido — escribe líneas con más contenido o más escenas, nunca pienses en
   alargar el clip con silencio. La cuenta de escenas va en cada
   `SKILL.md`. Listo cuando el primer clip ya es el conflicto, cada escena empuja la historia y el último deja la
   pregunta.
3. **Personajes.** Los que falten, con `generar_imagen` en `formato` `9:16`, a `personajes/<nombre>.jpg`, uno por
   imagen. Cuerpo humano completo (dos brazos, dos manos, dos piernas y dos pies), de frente y de pie, con su
   ropa, sobre fondo claro y liso; la cabeza es lo que diga el estilo. El pedido va en inglés con la plantilla de
   cada `SKILL.md`. Míralos: si uno no salió como dice `ELENCO.md`, pídelo otra vez diciendo qué corregir. Listo
   cuando cada personaje del capítulo tiene su hoja y su renglón en `ELENCO.md`.
4. **Lugares.** Cada lugar del guion, vacío, con `generar_imagen` en el formato del video, a `lugares/<lugar>.jpg`
   del proyecto, sin personas ni texto y con el mundo de la novela: el que diga el estilo (en `novela-clips`, el párrafo de su
   `MUNDOS.md`), igual en todos. Una de antes sigue con la luz y el acabado de sus cuadros. Listo cuando cada lugar
   tiene su imagen.
5. **Cuadros.** El primer cuadro de cada escena, con `generar_imagen` en el formato del video y en `referencias`
   las hojas de quienes salen más la del lugar (cuatro como mucho), a `cuadros/esc-<NN>.jpg`. El pedido nombra a
   cada uno por su aspecto y dice dónde está, hacia dónde mira, su gesto al empezar la escena, qué tiene en las
   manos, el plano, que quien habla está delante y de frente, que todos tienen la boca cerrada, y que todo coincida
   con las referencias y sin texto. Mira todos en una hoja (`node <base>/scripts/hoja.mjs cuadros
   revision/cuadros.png`). Si uno cambió de cara o de ropa o salió con texto, pídelo otra vez: no gasta.
   **Antes de gastar, revisa cada cuadro** contra su fila del guion (el cuadro suelto si en la hoja no se ve): ¿quien
   habla está delante, más cerca y de frente?, ¿los que callan tienen la boca cerrada?, ¿la utilería está en la mano
   que toca y sigue como en el cuadro anterior? Lo que falle se pide otra vez (gratis) antes de pedir el clip. Anota
   una línea por escena en `revision/cuadros.md`:
   `esc-02 · habla: the pineapple woman in the green dress, derecha, delante · callan: the apple man in the blue
   shirt, boca cerrada · acta: mano derecha de él, como en esc-01 · ✓`. Listo cuando los personajes se ven iguales
   en todos y cada escena tiene su línea con ✓ en `revision/cuadros.md`.
6. **Clips.** Mira con `estado_flow` sin `id` cuánto les queda a sus cuentas. Dile al usuario cuántos clips son,
   cuánto gastan y si alcanzan (paso «Lo que no se negocia»), y pídelos todos seguidos, sin esperar uno para pedir
   el siguiente. Se reparten entre sus cuentas. Usa `generar_video` con `primerCuadro` `cuadros/esc-<NN>.jpg`, el
   formato del video, Veo 3.1 - Lite (salvo que el usuario pida otro) y `salida` `clips/esc-<NN>.mp4`. El prompt,
   en inglés, describe la acción **solo lo que se ve**: gestos, posturas, miradas, objetos — nunca cómo suena
   («angrily», «laughing», «sighs»); el audio es la línea dicha y nada más. Quién habla y quién calla va como en
   «Quién habla en el clip» (arriba, con su ejemplo): por aspecto y sitio, con la ficha de voz copiada igual que en
   `ELENCO.md` delante de la línea, en español y entre comillas. Las líneas que dice el clip quedan también en
   `dialogos/esc-<NN>.txt` (escríbelas antes de pedir los clips: el estilo que tenga `revisar.py` las lee y dice si dan para lo
   que tiene que durar), tal cual y sin más texto, para que `unir.py` compare lo que se oyó con el guion, y en
   `dialogos/esc-<NN>.json` como `[{ "quien": "<personaje>", "aspecto": "<su aspecto y sitio, como en el prompt>",
   "ficha": "<su ficha de ELENCO.md>", "texto": "<su línea>" }]`, para `comprobar_voz.py`. Al final, el cierre de
   cada `SKILL.md`
   (`static camera, no music, no subtitles, no text on screen, clean dialogue audio only — no laughter, no sighs,
   no non-verbal sounds, no ad-libs`). Espera los pendientes con `estado_flow`. Listo cuando están todos
   los clips y sus voces cuadran (abajo). Si una cuenta se quedó sin créditos, la herramienta ya pasó a otra. Si ninguna puede, dile al
   usuario cuántos faltan y cuándo vuelven sus cuentas, y para ahí. Si Flow rechaza un clip por su contenido
   (derechos, política de Google), no es la cuenta: cámbialo de verdad y pídelo otra vez (con `escena` = su
   número); si cae otra, la versión 100 % original (sin personajes, marcas ni personas con derechos); si cae la
   tercera, déjalo fuera y sigue: el video sale con los demás, y al final se lo dices al usuario.
   **Las voces.** Con todos los clips, corre `python <base>/scripts/comprobar_voz.py clips/esc-<NN>.mp4
   dialogos/esc-<NN>.json` por cada escena que tenga diálogo (las que no, no hace falta). Mide el tono real de
   cada línea y lo compara con la ficha: la transcripción solo devuelve palabras, no quién habla, así que este
   paso es el único que detecta que Veo le dio la frase a otro personaje. Ante un `FALLA`, mira en una hoja del clip
   quién movió la boca: si fue el que calla, el cuadro lo favorecía —rehazlo (gratis) con quien habla más cerca y de
   frente— y regenera el clip con el prompt revisado contra «Quién habla en el clip»; si vuelve a fallar, encuadre
   más cerrado en quien habla y otra regeneración y, si a la tercera sigue:
   - `Voces: tts` o `auto` → esa escena pasa a TTS: se elige la voz del catálogo que pida la ficha (sección
     «Voces»), se escribe `voces/personajes.json` si falta y `voces/esc-<NN>.json` solo para las escenas caídas, y
     `unir.py` las monta con voz fija mientras las demás quedan con Veo. **Ojo con la mezcla**: si un personaje
     habla también en escenas que quedaron con Veo, su voz cambia a mitad del video — en ese caso se pasan a TTS
     todas las escenas donde habla ese personaje (no las del otro, que conserva la suya de Veo).
   - `Voces: veo` → se deja y se le avisa al usuario en la entrega.
   Las `dudoso` y `sin medir` no se repiten: se dicen en la entrega.
7. **Montaje.** `python <base>/scripts/unir.py <nombre> --estilo <estilo> --formato <formato>` se corre desde la
   carpeta del proyecto. Transcribe cada clip y le corta el final muerto: Veo deja de 1 a 2 s en que nadie habla ni
   se mueve, y se corta a 0,35 s de su última palabra. Luego une los clips en orden, masteriza el audio a −14 LUFS y
   pone los subtítulos en bloques de hasta tres palabras, con la más larga en amarillo.
   **Lo que decides va en el proyecto, no en banderas.** «Rearmar» y «Exportar» del Editor corren otra vez `unir.py`
   solo con lo guardado en `recortes.json`: una bandera que pasaste a mano se pierde en el siguiente rearme. Cada
   decisión se guarda con el MCP `editor` (abajo) o en su campo de `recortes.json`, y luego corres `unir.py` sin
   bandera:
   - **Dónde acaba un clip.** Si en un clip pasa algo tras la última palabra (un golpe, un grito, la cara del remate),
     el corte se lo come: mide dónde acaba (el volumen cada medio segundo y una hoja del final del clip) y guarda su
     fin con `trim`: `{ "tipo": "trim", "clipId": "esc-<NN>", "hasta": <s> }`. El `hasta` manda sobre el corte
     automático.
   - **Un clip sin recortar** es `hasta` igual a su `duracion` (la que da `timeline_leer`). Nunca para «llegar» a los
     segundos pedidos: el aire muerto dentro del clip no es duración, es el silencio que hace feo el video; la
     duración la da el guion (más escenas o líneas con más contenido, no clips más largos).
   - **Sin subtítulos**, si el usuario no los quiere: `"subtitulos": []` en `recortes.json` (todavía no hay acción
     para eso). Si el archivo no existe, se crea con `{ "version": 2, "clips": {}, "subtitulos": [] }`; si existe, se
     le añade solo esa clave.
   - **El largo total pedido**, solo para recortar lo que sobra al final cuando los clips ya pasan de largo: se
     traduce una vez al `hasta` del último clip. El `total` de `timeline_leer` dice cuánto sobra; si sobra más que
     todo ese clip, se quita con `delete` y lo que queda sale del `hasta` del nuevo último. No hay un campo aparte
     para el largo: queda en esos `hasta`, y `--duracion` no se usa para armar el video.
   Si `unir.py` para con «Escenas que no dicen lo del guion», una escena dijo otra cosa: regenera ese clip con el
   prompt corregido (o con la línea más corta) y vuelve a unir; `revision/sospechosas.txt` dice qué se esperaba y
   qué se oyó. Si están bien de verdad, `--forzar`. Solo para cuando tú corres `unir.py`: el «Exportar» del Editor y
   tu acción `render` no se detienen, y al acabar avisan de esas escenas (en `escenas` de `timeline_estado`: qué pide
   el guion y qué se oyó). Si ves ese aviso, trátalo igual: regenera lo que se pueda. En la entrega dile al usuario
   qué escenas quedaron distintas y que el Editor se lo avisará al exportar. Mira `revision/transcripcion.txt` contra el
   guion y una hoja del video (`node <base>/scripts/hoja.mjs out/<estilo>-<nombre>.mp4 revision/hoja.png --cada
   2`). Si un clip dice otra cosa, habla con la voz de otro, cambia a un personaje o trae texto, repítelo una vez
   con el prompt corregido. Repetirlo gasta otra vez: si sigue mal, déjalo y díselo al usuario. Al final,
   `node <base>/scripts/comprobar.mjs out/<estilo>-<nombre>.mp4 --duracion <s> --fps 30 --tamano <1080x1920 o
   1920x1080>`. Si el estilo tiene su `medir.py`, córrelo con el video terminado: dice cuánto falta para lo pedido. Un clip más
   gasta créditos: nunca lo pidas para llegar sin que el usuario diga que sí. Listo cuando pasa y cada escena dice lo del guion. Las banderas de `unir.py` (`--hasta`,
   `--sin-recortar`, `--sin-subtitulos`, `--duracion`) quedan solo para probar algo una vez, nunca para el video que
   entregas.
   **El Editor y el MCP `editor`.** El usuario edita el video en la pestaña Video del hilo, y lo que cambia vive en
   `recortes.json` de la carpeta del proyecto. Tú editas lo mismo con el MCP `editor`: `timeline_leer` (clips con su
   `duracion` y su corte automático `finAuto`, los bloques en tiempo de salida, audios, textos y `total`),
   `timeline_acciones` (las acciones del Editor: `trim`, `split`, `delete`, `reorder`, `detachAudio`, `setVolume`,
   `setTransition`, `addText` y las demás) y `timeline_estado` (cómo va un rearme). Cada acción se guarda en
   `recortes.json`, queda en `revision/acciones.jsonl` y se ve al momento en el Editor abierto. No escribas a mano en
   `recortes.json` lo que una acción guarda. Si te piden «quitar el ruido del principio del clip 3», es `trim` con
   `desde` y otra vez `unir.py`; nunca regeneres el clip por un ruido de arranque. Mientras trabajas en la carpeta,
   el rearme lo corres tú con `unir.py`: la acción `render` espera a que termines.
   `addMedia` {medio, ruta} añade un video, una imagen o un audio que ya está en la carpeta del proyecto.
8. **Portada.** Según [`PORTADA.md`](PORTADA.md): el personaje del conflicto, grande y con la cara del momento más
   fuerte, y de 2 a 5 palabras del drama. Van tres cuadros del video de referencia, para que sea el mismo elenco.
   En vertical va de primer fotograma (`portada.mjs`). En horizontal, `portada.png` es la miniatura de YouTube. Lo
   propio de cada estilo va en su `SKILL.md`. Entrega la ruta del video, el guion, los créditos gastados y con qué
   cuentas, y lo que no revisaste: el audio no lo oyes, solo lo transcribes.

## Lo que cambia por estilo

El reparto, el mundo, las escenas y el cierre de cada clip los define la `SKILL.md` de cada estilo de clips.
