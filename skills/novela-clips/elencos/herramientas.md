# Elenco: herramientas de programación

Una telenovela cómica de lenguajes y herramientas de programación, en 3D: cuerpo humano y una cabeza de diseño nuestro que
recuerda a cada herramienta, con un signo en la frente que dice cuál es.

**Si el personaje ya está en `ELENCO.md`, no leas la regla de diseño para él.** Úsalo como es: su hoja, su aspecto y su ropa,
aunque su cabeza sea el logo y no lleve signo. No lo rediseñes ni se lo añadas, salvo que el usuario lo pida. La regla es para
los que se dibujan por primera vez.

## Cómo son

- **La cabeza toma la idea del símbolo de la herramienta y la dibuja de otra manera.** Se reconoce de un vistazo y no es el
  logo. Cambian las cuatro cosas, no una:
  1. **Silueta y proporción:** más ancha, más alta, ladeada, abierta, con una pieza de más o de menos.
  2. **Volumen y material:** de qué está hecha (cerámica, cuero, madera, hierro), con su grosor y su desgaste.
  3. **Un detalle propio** que el símbolo no tiene: una esquina doblada, un remiendo, unas cajitas de peinado.
  4. **Colores vecinos:** recuerdan a los suyos sin ser los exactos (ámbar por amarillo, pizarra por azul).
- **En la frente, un signo de uno a tres caracteres** que dice qué herramienta es o qué hace: un número, un símbolo de código,
  un código de error. Va en relieve o grabado en el mismo material de la cabeza, con letra gruesa y sencilla de taller, nunca la
  del logo; centrado sobre las cejas y de un quinto del ancho de la cabeza.
- Ojos, cejas y boca grandes, integrados en la cabeza. El cuerpo es humano, con ropa de calle sin logos ni letras.
- **El drama:** deploy del viernes, herencia del código legacy, merge conflict, bug en producción, auditoría, despido,
  traición entre frontend y backend. La gracia es que la herramienta es el personaje y que su forma pesa en la historia.

## Resueltas

Las celdas van en inglés porque se copian tal cual en el pedido. Dos personajes de una novela no comparten silueta ni signo.
Lo demás de la plantilla no se cambia: los mismos ojos, la misma boca y el mismo desgaste en todos es lo que los hace un elenco.

| Herramienta | Silueta (`HEAD`) | Colores (`COLORS`) | Material (`MATERIAL`) | Frente (`SIGN`) | Ropa (`CLOTHES`) |
| --- | --- | --- | --- | --- | --- |
| Python | a heavy knot of two very thick cords crossed once, like a pretzel, the face across the front where they cross, both ends cut flat and standing up on top like two short tufts of frayed fiber | slate blue cord, honey cord | waxed cotton rope with visible strands | `3` | honey cardigan over a slate shirt |
| JavaScript | a chunky block tilted a few degrees, worn round edges, the top left corner folded down like a dog-ear | burnt amber with a dark cocoa underside | thick glazed ceramic with hairline cracks | `{ }` | cocoa bomber jacket, amber scarf |
| TypeScript | a tall narrow block with three stair steps cut into the right side, like an index drawer | steel blue with pale gray steps | satin lacquered wood with a brass label rail | `<T>` | pressed steel-blue shirt, gray tie |
| HTML | a wide breastplate with a notched chin and flared upper corners, hammered dents | terracotta with a copper rim | thick leather over hammered copper | `</>` | rust work apron over a cream shirt |
| CSS | a slim curved plate made of seven overlapping fish-scale tiles, one tile slightly loose | periwinkle fading to plum | hand-painted enamel tiles | `#` | plum blouse with a periwinkle silk vest |
| React | a smooth round pebble circled by three thick uneven hoops, one of them broken and tied with cord | seafoam pebble, dark teal hoops | river stone and bent cane | `JSX` | dark teal overalls, seafoam sweater |
| Node.js | a tall six-sided lantern, wider at the bottom, with beveled ribs and a small stem on top | moss green with lichen-gray ribs | carved wood with green wax | `I/O` | moss corduroy jacket |
| Git | a leaning rhombus that grows into a trunk and forks on top into two short branches ending in round buds | rust red bark, pale peach buds | knotted wood with polished buds | `+/-` | rust lumberjack shirt, peach undershirt |
| Docker | a stubby tugboat bow seen from the front, tall and pointed at the chin, a thick rope bumper as an upper lip, three cargo boxes of different sizes strapped crooked on top like a tilted hat | petrol blue bow, sand and rust boxes | wet rubber and chipped painted metal | `:80` | sand dockworker coat, petrol wool sweater |
| Kubernetes | a ship's wheel with eight worn handles and a solid domed hub that holds the face, one handle wrapped in rope | dark indigo wood, dull brass hub | varnished wood and aged brass | `K8s` | indigo captain coat with plain brass buttons |
| PHP | a very wide cushion-like oval with two folded lobes at the sides and a short stub in the middle as a nose | lavender gray with violet seams | quilted felt with heavy stitching | `$` | violet knitted vest, gray shirt |
| Java | a tall tapered mug, one handle as an ear, a solid curl of steam frozen on top like a quiff | brick red with a milky steam curl | rough stoneware with a glazed drip | `JVM` | brick tweed suit, cream shirt |
| SQL | three thick stacked discs that do not line up, the middle one pushed forward to hold the face | graphite with thin mint edges | brushed steel with rubber gaskets | `SQL` | graphite archivist coat, mint gloves |
| Rust | a square anvil-like jaw under half a cogwheel worn as a cap, five blunt teeth over the brow, one of them missing | burnt orange over dark iron | pitted cast iron with flaking oxide | `&` | heavy brown mechanic jumpsuit |
| C++ | a thick forged ring open on the right side, with square cut ends and the face in the solid center | navy with cold silver cut ends | forged steel with hammer marks | `++` | navy boiler suit, silver zipper |
| La web | a wide window frame with three round knobs on the top bar and a cracked lower corner | pearl gray with coral knobs | painted wood and old glass | `404` | pearl raincoat, coral boots |

La cabeza de La web es la de cualquier página que no carga: sirve para el servidor caído, el sitio viejo o el navegador.

## Diseñar una nueva

1. Di en una frase qué objeto es su símbolo (una espiral, un rayo, un pájaro) y qué hace la herramienta. Si no la conoces,
   compruébalo en una fuente fiable; si no lo encuentras, pregunta al usuario. No inventes un símbolo.
2. Escribe las seis columnas cambiando las cuatro cosas de arriba. Un animal se vuelve objeto o escultura: nunca un animal real
   ni la mascota de la herramienta.
3. El signo: de uno a tres caracteres, distinto de los demás del elenco, de los que un programador escribe con ella. Mejor
   signos y números que letras; nunca la inicial con la forma del logo.
4. Tapa el signo: si la silueta sola ya no recuerda a la herramienta, está demasiado lejos. Destápalo y quita los colores: si
   queda el logo, está demasiado cerca.

**Si el usuario insiste en el logo oficial**, díselo en una línea («Ese logo tiene dueño, y podría reclamar el video») y haz lo
que él decida. No lo vuelvas a preguntar, y anótalo en su renglón de `ELENCO.md`.

## Lo que no va

- **Nada escrito, salvo el signo.** El signo no es un letrero: es parte de la cabeza, como una cicatriz. Se describe una vez,
  viene de la hoja y sigue igual en todos los clips. Todo lo demás va sin texto: ni en la ropa, ni en las paredes, ni en las
  pantallas, que salen apagadas o con luz lisa. Los subtítulos los pone `unir.py`.
- **El nombre de la herramienta no entra en los pedidos** de imagen ni de clip, ni las palabras `logo`, `brand` u `official`: con
  ellas el modelo dibuja el logo. Se describe la forma.
- **Personas reales:** nunca la imagen de una persona real identificable.
- Un objeto cualquiera en vez de la cabeza (una papelera, una caja, un casco) ni una cabeza humana con el símbolo pegado.

## El reparto

El renglón de `ELENCO.md` lleva nombre, qué herramienta es, su silueta, sus colores, su material, su signo, qué ropa lleva, su
aspecto, su voz y en qué capítulos sale. **El aspecto** es una sola frase con hombre o mujer, la cabeza en pocas palabras, el
signo y la ropa: `the man with the slate-and-honey knotted rope head, a raised "3" on his forehead, and the honey cardigan`.
Se copia igual, palabra por palabra, en cada cuadro y en cada clip: es lo que mantiene la misma cabeza y el mismo signo.

Un elenco de cuatro a seis funciona mejor que uno de doce. Cada uno necesita una silueta distinta y una personalidad que se
entienda en un solo plano.

## En los pasos

- **Cuento de escenas:** de 8 a 12 (de 64 a 96 s).
- **El guion** (paso 2): el drama tiene que entenderse sin saber programar: el lenguaje es el disfraz, no el chiste.
- **La hoja del personaje** (paso 3), en inglés, con las celdas de su fila:

  ```text
  One stylized 3D animated character, full body, standing upright, facing the camera, neutral pose, centered on a plain light
  gray background. The head is an original sculpted object: <HEAD>. Head colors: <COLORS>. Head material: <MATERIAL>, with real
  thickness, small wear marks and soft reflections. Two large round eyes with brown irises, thick dark eyebrows and a flexible
  mouth are built into the surface of the head. On the forehead, centered above the eyebrows and seen straight from the front,
  the characters <SIGN> are sculpted in low relief from the same material as the head, bold plain workshop lettering, one fifth
  of the head width, perfectly legible.
  The body is fully human: two arms, two hands, two legs, two feet, natural proportions. A <man or woman>, <PERSONALITY>,
  wearing <CLOTHES>, plain fabric without prints. Even soft studio light, fine surface detail, clean finish.
  The sculpted forehead characters are the only writing in the whole image. No other letters, numbers, labels, emblems or
  watermark. Not a helmet, not a mask, not a human head, not a real animal.
  ```

  Una ya rellena, la de Python:

  ```text
  One stylized 3D animated character, full body, standing upright, facing the camera, neutral pose, centered on a plain light
  gray background. The head is an original sculpted object: a heavy knot of two very thick cords crossed once, like a
  pretzel, the face across the front where they cross, both ends cut flat and standing up on top like two short tufts of frayed
  fiber. Head colors: slate blue cord, honey cord. Head material: waxed cotton rope with visible strands, with real thickness,
  small wear marks and soft reflections. Two large round eyes with brown irises, thick dark eyebrows and a flexible mouth are
  built into the surface of the head. On the forehead, centered above the eyebrows and seen straight from the front, the
  character "3" is sculpted in low relief from the same material as the head, bold plain workshop lettering, one fifth of the
  head width, perfectly legible.
  The body is fully human: two arms, two hands, two legs, two feet, natural proportions. A man, calm and a little smug, wearing
  a honey cardigan over a slate shirt, plain fabric without prints. Even soft studio light, fine surface detail, clean finish.
  The sculpted forehead character is the only writing in the whole image. No other letters, numbers, labels, emblems or
  watermark. Not a helmet, not a mask, not a human head, not a real animal.
  ```

- **Mira cada hoja antes de seguir.** ¿El signo se lee y es el suyo, sin letras de más? ¿La silueta recuerda a la herramienta
  y no es su logo? Lo que falle se pide otra vez nombrando el error concreto, con el intento en `referencias`; las hojas de Flow
  no gastan. Si el signo sale mal a la tercera, cámbialo por uno más corto, en su renglón y antes de hacer ningún cuadro.
- **Los cuadros** (paso 5): el aspecto copiado, y al final `The forehead characters stay exactly as in the reference sheets and
  are the only writing in the image.` Si en un plano abierto el signo se deforma, acerca el plano. En `revision/cuadros.md`,
  cada renglón añade el signo de quien sale: `signo: 3, igual que en la hoja`. Sin eso no lleva ✓.
- **El cierre del clip** (paso 6), en inglés: `static camera, no music, no subtitles, no added text on screen,
  no extra logos, no realistic animals, clean dialogue audio only — no laughter, no sighs, no non-verbal sounds,
  no ad-libs`. Delante, si alguno lleva signo: `heads and forehead characters stay solid and unchanged from the first frame`.
- **La portada** (paso 8): un título gancho de 2 a 5 palabras que resuma el conflicto o giro más fuerte del
  episodio («¡SE CAYÓ PRODUCCIÓN!», «BORRARON MAIN», «EL DEPLOY ARDIÓ»), no el nombre de la serie. El protagonista del
  conflicto, grande y con expresión intensa, con su cabeza, su signo y su ropa de siempre; título en mayúsculas de 2 a 3
  líneas, un color dominante de su cabeza y como máximo un acento fuerte, nunca arcoíris, sin tapar la cara ni el signo.
  Genera la portada con tres cuadros del propio video como referencias y mira que el título se lea exacto en la miniatura.
