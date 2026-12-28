# Editor: la declaración de la línea de tiempo (`src/edicion.json`) en los 13 estilos

Estado real (revisado en código) y plan de implementación por fases. No inventar funciones: lo que no esté aquí marcado
como hecho, no existe. La referencia de arquitectura del Editor con clips está en `docs/agents/editor-clips.md` y el
contrato del motor de video en `skills/video-base/MOTOR.md`.

## El problema

El usuario pide que el agente, al generar un video de cualquier estilo, entregue además del MP4 montado **todo lo
editable** en el Editor: escenas, clip, video, audio, textos, subtítulos, sonido de fondo, música y efectos, y que el
agente conozca bien la línea de tiempo.

Hoy eso pasa en **11 de los 13 estilos** por la declaración (`src/edicion.json`). Los **2 estilos de clips** no la
necesitan: **frutinovela** (modo `clips`: el Editor lee su `recortes.json` y los propios `clips/`) y **video-clips** (sin
plantilla: `hacer.py` deja en cada `editor/<clip>/` un `recortes.json` con el gancho y los subtítulos, issue 371;
con introducción, contexto o comentario, también sus planos, voces, paneles y textos, issue 723). Los que no lo hacían eran los 5 estilos
del grupo B con plantilla —explicativo, el-diff, reel-collage, video-propio y stickman—, que entregaban el MP4 pero el
Editor no podía mostrar sus pistas porque su pipeline nunca escribía la declaración.

La regla de oro (confirmada en `server/recortes.ts` y en `.trae/memory` del proyecto): **la línea de tiempo se arma desde
la declaración, nunca desde el MP4**. El MP4 de `out/` es la entrega, no la fuente. Un elemento es editable **solo si
tiene su archivo propio declarado**.

## El contrato: dos archivos con el mismo nombre

Hay dos `edicion.json` distintos, en sitios distintos, y no se deben confundir:

| Ruta                             | Qué es                                                     | Quién la escribe                                                                     | Quién la lee                                                                        |
| -------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `<proyecto>/src/edicion.json`    | **Declaración del motor**: la línea de tiempo del proyecto | El director del estilo (`comp.py`/`director.py`) + el bloque `sonido` del `hacer.py` | `leerDeclaracion()` de `server/recortes.ts` y `skills/video-base/scripts/remate.py` |
| `<proyecto>/public/edicion.json` | **Edición a mano (V8)**: los retoques del usuario          | El Editor (al guardar)                                                               | `plantilla/src/edicion.ts` de cada estilo durante el render                         |

Esta implementación trata **la primera** (`src/edicion.json`). De la segunda, aquí solo se documenta su clave `capas`
(lo cambiado en las capas editables, Spec 15.P: ver «Las capas editables», abajo).

### Qué lee el Editor de la declaración

`leerDeclaracion(proyecto, origenClip?)` en `server/recortes.ts` (aprox. líneas 273-329) traduce `src/edicion.json` a
filas del Editor:

- `sonido.voz` → carril 0 (voz, `esVoz`).
- `sonido.musica` → carril 1 (música de fondo).
- `sonido.sfx[i]` → carril 2 (efectos).
- `clips[]` y `videos[]` → una fila por capa, según el tipo de su `pieza` (ver «El contrato de las capas», abajo):
  textos, tarjetas y materiales en la fila de textos; subtítulos en la de subtítulos. Todas con `ref: true`: se ven y
  se eligen, pero no se guardan en `recortes.json` ni se re-aplican. Las marcadas `editable` se editan (15.P, abajo).
- `doc.subtitulos` → subtítulos (palabra a palabra: `inicio`/`fin` en segundos y sus `palabras[]`; si los trae, mandan
  sobre las capas de subtítulo), todos con `ref`: son los que el render ya quemó en el MP4, así que se ven y se recorren
  pero **no se guardan en `recortes.json` ni se dibujan en la previa** (saldrían dobles). Cada palabra puede traer las
  marcas del estilo (`clave`, `caja`, `icono`) y cada fila su `color` (el tema de su escena, ya resuelto por la skill).
- `doc.estiloSubtitulos` → el estilo propio de esos subtítulos (`posicionY`, `tamano`, `cajaColor`…): marca
  `subtitulosPropios` para que el inspector use el editor de subtítulos del estilo. El aspecto y el **contenido**
  (texto y tiempos por palabra) se editan en la pieza «Subtítulos» del video por el canal V8
  (`public/edicion.json` → `EdicionSubtitulos`/`SubtitulosPropiosEditor` → `remate.py` → la plantilla):
  - El estilo: `subtitulos.{tamano,color,fuente,desplazaX,desplazaY,cajaColor}` — `fuente` es un id del registro
    global `shared/fuentes.ts` (todas las familias de los 13 estilos; la plantilla las carga con
    `@remotion/google-fonts` y `tema.ts` las resuelve a familia CSS).
  - El contenido: `subtitulos.frases[]` (`{palabras:[{t,s,e,clave,caja,icono}]}`, segundos de la voz). Si está,
    reemplaza a las frases medidas de `voz.json` solo para los subtítulos (la sincronía de escenas sigue yendo por
    la voz real). El GET de recortes las fusiona con la declaración para que la línea y el inspector muestren el
    contenido efectivo; el POST `/edicion` avisa `evento: 'timeline'` para refrescarla.
- `doc.escenas` → escenas (vienen en **cuadros** y se pasan a segundos).

Reglas de `leerDeclaracion`:

- `ruta()` resuelve relativo a `public/` y **exige que el archivo exista**.
- `pista()` calcula `desde`/`hasta` en cuadros, `volumen` (tope 2) y `fin` en segundos. Los fundidos y el ducking de la
  música salen de su `ganancia` (abajo, «Los campos»).
- Devuelve `null` si no hay audios, textos, subtítulos ni escenas.
- `videos[]` solo da filas de material (de solo lectura): la fila de video sigue saliendo del MP4 de `out/` (ver F7).
- Solo se usa en `modo === 'post'`.

## El contrato de las capas (Spec 15.O)

Lo que un estilo declara de su composición, para que el Editor lo muestre. Es uno para los 13 estilos: el `Comp` del
motor ya lo escribe así, y cada estilo que declara capas a su manera pasa a escribirlo con el mismo ayudante (las
issues S-\*-1 de cada estilo).

### Los tipos

Cada capa de `clips[]` (HTML) o de `videos[]` (un clip) es de uno de estos tipos, y lo dice su `pieza`:

| Tipo        | Qué es                                                                                 | En el Editor                                   |
| ----------- | -------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `texto`     | Un texto encima: título, rótulo, eslogan, CTA, marca de agua, el puesto de un ranking  | Fila de texto con el texto de su HTML          |
| `tarjeta`   | Un bloque con su caja y uno o varios textos (la tarjeta del expediente, la de un post) | Fila de texto («Tarjeta») con todos sus textos |
| `subtitulo` | Una línea de subtítulos que dibuja la composición                                      | Fila de subtítulo con su texto                 |
| `material`  | Una imagen (el `<img src>` de su HTML) o un clip (`src` de `videos[]`)                 | Fila de texto («Material») con el archivo      |
| `adorno`    | Lo que no tiene texto ni archivo que cambiar: destellos, velos, viñetas, barras        | Ninguna                                        |

La `tarjeta` es aparte del `texto` porque lleva varios textos en una caja: el día que se edite (15.P) serán varios
campos, no uno. Una capa sin contenido (un `material` sin archivo, un texto vacío) no es fila; una `pieza` que no está
en la tabla de abajo, tampoco.

### Los campos

- **Toda capa:** `id` (único en el archivo), `f0` y `f1` (el cuadro en que entra y el que sale, a `fps`), `pieza`, y
  su contenido: `html` en `clips[]` (el texto es el del HTML sin etiquetas) o `src` en `videos[]` (relativo a
  `public/`). Las de `Comp` llevan además `z`, `cls` y `style`; las de `videos[]`, `desde` (cuadro de entrada en el
  clip), `velocidad` y `filtro`.
- **`editable`:** si falta es `false` y la fila es de solo lectura. `true` solo en un `texto`, una `tarjeta` o un
  `subtitulo` de un estilo cuya plantilla lee lo cambiado (`capas`, ver «Las capas editables»): el Editor edita sus
  palabras y su tramo. Hoy lo escribe Publicidad.
- **`subtitulos[]`:** las líneas medidas palabra a palabra (`id`, `inicio`, `fin` en segundos, `texto` y
  `palabras[]` con `t`, `s`, `e`, y las marcas `clave`, `caja`, `icono`). Si están, son los subtítulos de la fila y
  las capas de tipo `subtitulo` no se suman.
- **`estiloSubtitulos`:** el aspecto propio de esos subtítulos (`posicionY`, `tamano`, `cajaColor`, `colores`…), que
  abre el editor de subtítulos del estilo (V8, arriba).
- **`videos[]`:** los clips de la composición, cada uno una capa de tipo `material` (o la `pieza` que diga la tabla).
- **`sonido`:** `voz`, `musica` y `sfx[]`, cada una con `src` (relativo a `public/`), `desde` y `hasta` en cuadros y
  `volumen`. La música puede traer `ganancia`: su envolvente (fundidos y ducking bajo la voz) como una lista de
  ganancias, una cada 50 ms desde su `desde` (`ganancia_musica` de `pistas.py`). El Editor no guarda la curva:
  `ajustesDeGanancia` (`shared/recortes.ts`) la vuelve el `fadeIn`, el `fadeOut` y el `ducking` de la pista (15.N), los
  que menos se apartan de ella en dB, y la música se edita como cualquier otra.
  - video-documental declara la voz (la grabación) y la cama (la de `bed-mix.py`, ya con su nivel y sus cortes, sin
    `ganancia`) en dos pistas. Con `aspecto` y sin canción del usuario, la cama es la que compone `banda.py`.
  - El ducking del estilo sigue cada palabra y el del Editor es uno mientras suena la pista de voz: queda en su mediana,
    con el tope del Editor (0,95, −26 dB). Medido con voces inventadas: a −14 LUFS, el estilo baja la música unos 28 dB
    (de 24 a 31) y el Editor 26; a −20 LUFS, 23 y 23; a −26 LUFS, 17 y 17. Es igual en todos los estilos que la declaran
    (Crimen, Política, Historia narrada y Video propio): solo cambian sus fundidos. En una pausa larga de la voz el estilo suelta
    la música y el Editor no.
  - Una envolvente rota, vacía, callada o más corta que la música se ignora: la pista abre sin fundidos ni ducking.
  - Solo cuenta mientras `recortes.json` no tiene sus `audios`: lo que la persona guardó manda, como en las demás pistas.

### Los nombres de cada pieza

Cada nombre que escribe algún estilo tiene un tipo, y uno solo. Esta tabla es la misma de `PIEZAS_DECLARADAS`
(`shared/recortes.ts`) y la de `skills/video-base/scripts/declaracion.py`; `server/declaracion.test.ts` comprueba que
las tres dicen lo mismo. Un nombre nuevo se suma en las tres. Los plurales son nombres viejos: se siguen leyendo y el
ayudante los escribe en singular.

| Nombres de `pieza`                                                    | Tipo        | Quién los escribe                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `texto`, `textos`                                                     | `texto`     | publicidad (titular y `sub` sobre el material), video-propio (el título, el subtítulo y los pies de foto de cada escena), video-explicativo (`textos`, sus tarjetas de `escribir.mjs`), video-documental (las palabras grandes), reel-collage, video-el-diff (rótulos y sellos de goma) |
| `puesto`                                                              | `texto`     | video-top (el número y el título de cada puesto)                                                                                                                                                                                                                                        |
| `titular`                                                             | `texto`     | video-politica (el banner), video-el-diff (el gancho del vertical), video-explicativo con `aspecto` (el titular y los letreros)                                                                                                                                                         |
| `eslogan`, `cta`, `nombre`, `sitio`, `oferta`, `marca`                | `texto`     | publicidad (el cierre de marca, la oferta y la marca de agua), video-el-diff (`marca`, el sello del programa)                                                                                                                                                                           |
| `tarjeta`                                                             | `tarjeta`   | video-crimen, video-top, publicidad (el titular y el `sub` de una escena sin material), historias narradas, reel-collage, video-propio (la apertura y el cierre), historia-real (sus bloques de letras y el documento), video-explicativo con `aspecto`                                 |
| `subtitulo`, `subtitulos`                                             | `subtitulo` | video-crimen, video-top, publicidad, video-politica, video-documental; historias narradas (`subtitulos`, antes de 15.O), historia-real                                                                                                                                                  |
| `material`                                                            | `material`  | video-crimen, video-top, publicidad, video-politica, video-propio (`videos[]`), video-documental (fotos, clips, páginas, la cámara y su recorte), video-el-diff (los recortes), historia-real (cada foto y cada clip)                                                                   |
| `fondo`, `logo`                                                       | `material`  | historias narradas (`fondo`, el clip de fondo), publicidad (`fondo`, un color o un degradado: sin archivo, no es fila; `logo`), video-el-diff (`logo`)                                                                                                                                  |
| `adorno`, `capa`                                                      | `adorno`    | el `Comp` (`capa`, la de una capa sin pieza), video-documental (destellos, mosaicos, rejilla, fondos y la cita tecleada), video-el-diff (la mano que señala), historia-real (suelos, mapa, regla de los años y gráficas)                                                                |
| `flash`, `ghost`, `glow`, `velo`, `vignette`, `progreso`, `subrayado` | `adorno`    | video-top y publicidad (`flash`), publicidad (`subrayado` hasta 15.P: ahora va dentro del titular), historias narradas (`vignette`)                                                                                                                                                     |

video-top, con `puestos`, declara un `puesto` por nombre y valor de su tarjeta, una `tarjeta` por bloque de letras o celda del tablero,
un `texto` por rótulo suelto y un `progreso` por marcador suelto (con un puesto, va en la `tarjeta` de su nombre); el fondo de una gráfica es el
mismo hueco que la foto de su puesto, y se cambian a la vez; la foto de un `detalle` no se cambia: su lupa apunta a un sitio de ella.
historia-real declara además un `texto` por nombre de lugar en sus mapas y por rótulo suelto de una foto.
publicidad, en un anuncio con `planos`, declara el producto y las pantallas como `material` con su `hueco` (la sombra, el
reflejo y la luz son copias de esa foto y cambian con ella; lo que le cae dentro es otro), la niebla o el vapor como
`adorno`, el plató como `fondo`, cada titular como `titular`, la etiqueta del precio, cada beneficio y el nombre de un
testimonio como `tarjeta`, el sello de la rebaja como `oferta` y lo que barre de un plano a otro como `flash`.
video-politica, en sus análisis (no en los videos de antes, con foto y titular), declara una `tarjeta` por bloque de letras (la
franja con su fuente, un papel que llega encima) y otra por mesa: el lugar, lo dibujado y todos los papeles con sus letras, que
mueve la misma cámara. El `material` es cada foto, y `adorno`, la luz y lo que cruza entre dos escenas.
reel-collage declara un `texto` por letrero y una `tarjeta` por comentario, editables (S-REE-2), desde su lista
`src/textos.json` (la que dibuja su plantilla): `scripts/escribir.mjs` la lee de `src/datos.ts` con sus momentos ya en
cuadros, y `scripts/declarar.py` escribe cada entrada con este ayudante, con el `id` de la lista. Eso es en los proyectos de
antes: los que tienen `escenas.json` los escribe el `Comp`, con cada letrero, etiqueta y subtítulo editable y cada recorte,
hoja y objeto en su capa.
video-el-diff declara de solo lectura lo de encima de cada beat y, en vertical, el gancho, el sello del programa y sus
`subtitulos[]` (S-DIF-1): `declarar()` de `scripts/hacer.py` los lee de `src/timeline.json`, con el id
`<beat>-<tipo>-<n>`.
video-propio declara editables los textos de su montaje y sus líneas de subtítulos (S-PRO-1 y S-PRO-2), y sus
`subtitulos[]` medidos: `capas_editables()` de `scripts/hacer.py` arma las capas y las deja en `src/montaje.json` (lo que
dibuja su plantilla) y, las mismas, en la declaración. Los ids salen del de su escena (`intro`, `cierre` y `e<n>`, su
lugar en el plan): `e2-titulo`, `e2-subtitulo`, `e2-pie-1`, `intro-tarjeta`; cada texto dura lo que su escena. Las líneas
son `sub-<n>`, con los cuadros en que se ven. Ver «Las capas de «Video con tu material»», abajo. En un proyecto con `tema`
(#724) las arma `components/director.py` con los mismos ids y las dibuja `src/Tema.tsx`; el pie es `e<n>-pie-<turno>`, y el
sonido de cada clip que se conserva (`clip-…`) va en `sonido.sfx`, con su volumen. La prueba es
`server/temas-propio.test.ts`.
datos-animados declara editables todos sus textos y, por cada gráfica, una `tarjeta` que no se ve con los nombres de sus
filas y sus eventos (`da-rotulos`, cada uno en su `<span data-k>`): la gráfica los lee de ahí (`rotulosDe` de su
`edicion.ts`), así que un nombre cambiado sigue pegado a su barra mientras se mueve. Las cifras no se editan: salen de los
datos. La prueba es `server/datos-animados-capas.test.ts`.
mapas-animados declara editables sus títulos, notas, fuentes, tarjetas y subtítulos, y un `nombre` por cada nombre del mapa: cada
uno va dentro de su `data-ancla`, el punto del mapa al que sigue, así que uno cambiado se mueve con la cámara. Sus fotos son
`material` con su hueco. El mapa (territorios, rutas, frentes) lo pinta un lienzo desde `mapa` y no son capas. La prueba es
`server/mapas-animados-capas.test.ts`.
por-dentro declara editables sus títulos, notas, fuentes y subtítulos, y un `nombre` por cada rótulo del objeto: cada uno va
dentro de su `data-ancla` (la pieza y su punto), y el hilo lo tiende la plantilla en cada cuadro. El objeto, la cámara y los
cortes los pinta un lienzo desde `dentro` y no son capas. La prueba es `server/por-dentro-capas.test.ts`.
Los demás estilos no declaran capas: video-clips y frutinovela no tienen declaración (F6).
video-stickman declara, además de escenas, audio y `subtitulos[]`, una `tarjeta` que no se ve por cada lugar con letreros
(`rotulos-<lugar>`, cada renglón en su `<span data-rotulo="<lugar>.<letrero>">`): el mundo 3D los pinta con lo que cambie el
Editor (`letrerosEn` de su `letreros.ts`). Su música lleva `ganancia`. La prueba es `server/stickman-unicos.test.ts`.

### Escribirla: `declaracion.py`

`skills/video-base/scripts/declaracion.py` arma cada tipo en la forma de arriba: `texto`, `tarjeta`, `subtitulo`,
`adorno` y `material` (con `html` para una imagen o `src` para un clip), `subtitulo_medido` (una línea de
`subtitulos[]` desde sus palabras) y `escribir`, que deja el JSON de una vez (temporal y reemplazo; si falla a medias,
el de antes queda entero). Una `pieza` fuera de la tabla, o de otro tipo que el pedido, falla al escribirla. El `Comp`
del motor escribe cada capa por él (`capa`, `material` y `escribir`).

### En el Editor

Las filas declaradas sin `editable` son de **solo lectura**: en la línea de tiempo no se arrastran ni se recortan, y el
inspector muestra su tipo, su contenido y su tramo, sin campos. Guardar no las escribe en `recortes.json`: el servidor
descarta toda fila `ref`, y también un texto que llegue sin la marca pero con el `id` de una capa declarada, así que
`src/edicion.json` queda igual byte a byte. Los subtítulos con estilo propio (`estiloSubtitulos`) siguen editándose
por el canal V8, en su panel. Las filas `editable` se editan como se dice abajo.

## Las capas editables (Spec 15.P)

Decisiones del dueño en #164: lo editado va a la edición a mano (`public/edicion.json`) y el `final.py` del estilo
vuelve a dibujar con ello (D1 a); se editan **las palabras y los tiempos** de los textos, las tarjetas y las líneas de
subtítulos (una línea como un título: sus palabras, su inicio y su fin). Los adornos, no. Piloto: Publicidad. Una foto o
un clip del estilo se cambia por otro, en el mismo sitio: ver «Cambiar el material», abajo.

### Cómo lo dice un estilo

Cada capa editable lleva `editable: true` en `src/edicion.json`. La escribe el director con
`Comp(..., editables=True)` (o `declaracion.capa(..., editable=True)`), y **solo** el de un estilo cuya plantilla lee
`capas` (regla X6: una fila nunca parece editable si el render ignoraría el cambio). `declaracion.EDITABLES` y
`TIPOS_EDITABLES` (`shared/recortes.ts`) son los tipos que se pueden marcar: `texto`, `tarjeta` y `subtitulo`. Una
declaración sin la marca (un estilo que aún no las lee, o un proyecto de antes) se abre como siempre, de solo lectura,
aunque haya `capas` en la edición.

### El formato: `capas` en `public/edicion.json`

```json
{
  "capas": {
    "c24": { "f0": 70, "f1": 130, "huella": "93a51f4d" },
    "c29": { "texto": "DESPIERTA HOY", "huella": "0bf9afee" },
    "c36": { "texto": "TU CAFE YA LISTO", "huella": "a8c40871" }
  }
}
```

- La clave es el `id` de la capa en la declaración. Cada cambio trae solo lo que difiere del estilo.
- `huella`: la de la versión de la capa sobre la que se hizo el cambio (`huellaDeCapa`: su `pieza`, sus piezas de
  texto y su `f0`/`f1`, en FNV-1a de 32 bits, 8 cifras hexadecimales). El cambio solo se aplica si la capa con ese id
  tiene hoy esa huella: si el agente rehace la declaración en la misma carpeta y `c24` ya es otra capa, el cambio es
  huérfano. No se aplica ni en el GET ni en el render, el Editor no lo muestra, y el siguiente guardado de las capas lo
  quita. Un cambio sin huella también es huérfano.
- `texto`: el texto nuevo de un `texto` o una línea de subtítulos. Si la capa tiene una sola pieza de texto, va
  entera; si tiene varias (las palabras de una línea de karaoke), va una palabra por pieza. Las que sobran van cada una
  en una copia de la última pieza (`id="<id>-2" data-de="<id>"`), con su espacio, y la plantilla reparte el tramo de
  esa pieza entre ella y sus copias: cada palabra se enciende en su parte. Sin `id` que copiar, la última pieza se las
  lleva.
- `textos`: uno por cada texto de una `tarjeta`, en orden (las piezas de texto de su HTML; los huecos vacíos no
  cuentan). Lo que no es texto deja el del estilo; los de más se ignoran.
- **Los saltos de línea** de `texto` y de cada `textos` van como `\n`: los espacios juntos son uno, y un salto con sus
  espacios alrededor, un salto (`textoConSaltos`, `shared/recortes.ts`). Los que dibuja el estilo (un `\n` en un texto
  con `pre-line`, como la tarjeta del expediente) llegan así al campo del Editor (`piezasConSaltos`), y uno que escribe
  el usuario se queda en un `texto` o una `tarjeta`. Una línea de subtítulos va en un renglón: ahí un salto es un
  espacio (el Editor lo cambia al escribirlo, el servidor al guardar y la plantilla al dibujar). La plantilla dibuja
  cada salto como `<br>`. La huella sigue leyendo los textos en una línea (`piezasDeTexto`): un cambio guardado antes
  de los saltos cae en su capa igual.
- `f0`, `f1`: el cuadro de entrada y el de salida, enteros. Valen si `f1 > f0` y `f1` no pasa de la `duracion`.
- Un id desconocido, una capa sin `editable` o un tipo malo se ignora: nunca rompe el render ni el GET.
- Las piezas de texto y la huella son las mismas para el servidor (`piezasDeTexto` y `huellaDeCapa`,
  `shared/recortes.ts`) y para la plantilla (`plantilla/src/edicion.ts`); `server/edicion-capas.test.ts` comprueba que
  coinciden.

### Quién lo escribe y quién lo lee

- **El Editor**: una fila `editable` lleva su `estilo` (la versión del estilo) y, la tarjeta, sus `textos`. El
  inspector edita sus palabras (un campo por texto en una tarjeta) y la línea de tiempo la mueve y la recorta, con
  deshacer (`editarCapa` y `restaurarCapa` de `shared/recortes-acciones.ts`). Si ya no es la del estilo
  (`capaCambiada`), lleva el lápiz y «Restaurar la del estilo».
- **El servidor**: el GET aplica `capas` a las filas (`leerDeclaracion`). Guardar (`guardarCapasDelEstilo`) escribe
  en `capas` solo lo que difiere de la declaración, con su huella, y con `guardar()`; una fila igual a la del estilo
  (restaurada) quita su cambio, y un cambio huérfano sale. Nada va a `recortes.json` y `src/edicion.json` no se escribe nunca. El POST V8 (`/edicion`, el de las
  entradas de escena y los subtítulos propios) conserva las `capas` del disco: solo el guardado del Editor las escribe.
- **Las líneas medidas** (`subtitulos[]`, S-DOC-2): una línea cuyo `id` es el de una capa `subtitulo` editable sale
  como la fila editable de esa capa (`lineaEditable`), con el tramo de la capa, el que se ve en el cuadro, y no el de
  sus palabras (con ese, guardarla sin tocarla recortaría la capa). Lleva sus `palabras` mientras su texto y su tramo
  sean los del estilo. Las demás líneas medidas siguen de referencia, como antes.
- **La plantilla** (Publicidad: `conCapas` de `plantilla/src/edicion.ts`, pura): funde `capas` con las capas de la
  composición antes de montarlas, si la huella coincide. `repartir` (`Publicidad.tsx`) enciende las copias de una
  palabra de karaoke en su parte del tramo. Una capa movida corre con ella sus animaciones de GSAP (su entrada, el subrayado, el
  karaoke), por los cuadros que se corrió su inicio. Recortar el final no las corre. Sin `capas`, las capas son las
  mismas (el mismo objeto): un video de antes da al render lo mismo que antes.

### Lo que cambia al editar: la caja, los saltos y la salida (issue 186)

Una sola regla en las cinco plantillas que leen `capas` (Publicidad, Misterio y Crimen, el top, Política y las
historias narradas): lo común de su `plantilla/src/edicion.ts` es el mismo, letra por letra, entre dos marcas
(`// ---- Lo común…` y `// ---- Fin de lo común.`), y `server/capas-ajuste.test.ts` lo comprueba. Lo que se repite va
ahí, en las cinco; lo propio de un estilo (el fantasma del top, `conFantasmas`) va después de la marca del fin. El reel
de comedia (S-REE-2) lleva lo mismo en su `edicion.ts`, y `server/capas-reel.test.ts` lo comprueba: sus entradas de
`textos.json` se vuelven capas del contrato (`capaDelReel`, el mismo HTML que escribe `declarar.py`) y lo fundido vuelve
a sus componentes (`textosConCapas`).

- **La caja de un texto.** El director escribe en el elemento que lleva cada texto editable dónde lo dejó caber:
  `data-caja="<ancho> <tam> <em> <renglones>"` (`caja()` de `skills/video-base/scripts/declaracion.py`): el ancho en px,
  la letra del estilo en px (antes de que el director la achicara), lo que ocupa cada carácter en em con la fuente del
  estilo (`declaracion.EM`) y cuántos renglones parte el estilo solo (1 en un `nowrap` o en un texto de una línea por
  diseño). No se ve, y la huella no la lee. Si el Editor cambia un texto, `conCapas` vuelve a medir la letra de su caja
  (`tamQueCabe`): la del estilo si cabe, y si no la más grande, en px enteros, con que cabe, nunca por debajo de la
  **letra mínima legible**: el 70 % de la del estilo, redondeado hacia arriba. Cabe si cada renglón entra en el ancho y
  no hay más renglones que los del estilo; un salto escrito es un renglón como cualquiera (no parte la letra). Se mide
  por carácter, como el director cuando no tiene la fuente, para que la regla sea pura. Solo cambia el `font-size` de
  esa caja; un texto sin cambios, o una capa declarada antes de la caja, queda como estaba.
- **Lo que no cabe ni con la mínima** (`cabeEnSuCaja` falso) va en ella, recortado dentro de su caja: el elemento suma
  `overflow:hidden`, su ancho (`max-width`) y sus renglones (`max-height` en `lh`), centrado (`margin-inline:auto`; un
  `span`, `inline-block`), y lleva `data-no-cabe`. Así nunca sale del cuadro ni tapa lo de al lado.
- **Los avisos del Editor.** El GET manda a cada fila editable la caja de cada pieza (`cajas`, de `cajasDePiezas`), su
  lugar (`lugar`, de `lugarDe`) y `noCabe: true` si lo cambiado no cabe ni con la mínima (`noCabeLaFila`). La regla de
  `shared/recortes.ts` es la misma de las plantillas, y `server/capas-ajuste.test.ts` y `server/capas-crimen.test.ts`
  comprueban que dicen lo mismo. El Editor la vuelve a medir al escribir: la fila lleva una marca de aviso en la línea
  de tiempo y el inspector dice «Este texto no cabe: acórtalo».
- **Dos capas que se tapan** (`seTapan`): dos filas editables del mismo tipo del contrato (`texto`, `tarjeta` o
  `subtitulo`, no la misma pieza: un puesto y un titular del top son los dos `texto`), con el mismo lugar y a la vez
  (sus tramos se pisan, no solo se tocan). El lugar es la posición que declara el elemento de fuera de la capa en su
  `style` (`top`, `bottom`, `left`, `right` y `transform`, en orden); una capa sin posición declarada no se compara. Así
  se avisan un subtítulo alargado sobre el siguiente o dos titulares de Política, y no el karaoke del centro con el de
  abajo de las historias narradas. La fila lleva la marca, y el inspector dice «Se tapa con otra capa».
- **La salida sigue al fin.** `conCapas` dice cuánto se corrió el inicio (`corridas`) y el fin (`finales`) de cada capa,
  y `correr` (en la composición de cada estilo) corre cada animación de la capa lo que diga `corrimiento`: la salida (la
  que lleva la opacidad a 0, `esSalida`) con el fin, lo demás con el inicio. Hoy solo la tarjeta de las historias
  narradas tiene salida (su fundido); Publicidad, Misterio y Crimen, el top y Política no tienen ninguna en sus capas
  editables (sus textos se cortan con su tramo), así que alargarlas o acortarlas no corre nada.

### Cambiar el material (issues 662 y 667)

En Publicidad, la Historia narrada, la Historia real, Misterio y Crimen, el top, Política, el Documental y «Video con tu
material», la persona pone su foto o su clip donde va uno del estilo, desde el inspector. El sitio, el tramo, el filtro
y la cámara siguen siendo del estilo; ella elige el archivo, qué parte se ve y, en un clip, desde qué segundo. En un
sitio de foto solo va una foto; en uno de clip, un clip o una foto.

- **El hueco.** El director marca con `hueco` la capa que lleva un archivo suyo (y su `<img>`, con `data-hueco`), y
  `src/edicion.json` lleva `huecos`: `{"<id>": {"tipo": "foto"|"clip", "ref", "fuente", "nombre"?}}`; el Editor enseña
  `nombre` o, sin él, el del archivo. Los arma `con_huecos` de `declaracion.py`. El id es `<archivo>-<momento>`: de qué
  material sale (su referencia y, si es un archivo local, su contenido) y en qué palabra del guion entra. Así, una
  escena más o una foto repetida antes no mueve el cambio a otra. El logo no es un hueco, ni el documento fotografiado
  de la Historia real: su frase está marcada en ese papel. Sin `src/material.ts` en el proyecto no se declara ninguno:
  su plantilla no los dibujaría.
- **El cambio.** `public/edicion.json` → `material`:

  ```jsonc
  "material": {
    "<hueco>": {
      "src": "tuyo/medio-<16 hex>.jpg", "tipo": "foto", "nombre": "playa.jpg",
      "x": 0.5, "y": 0.5, "zoom": 1,     // qué parte se ve: 0–1, 0–1 y 1–3; siempre llena su sitio
      "desde": 1.2, "dura": 8,           // solo un clip
      "ancho": 1080, "alto": 1920,       // ya girado, como se ve
      "unico": true                      // el archivo del estilo salía una sola vez en el video
    }
  }
  ```

- **Cuándo vale.** Si el hueco sigue ahí. Si cambió solo su momento, lo sigue cuando el archivo salía una vez y sigue
  saliendo una. En lo demás (el agente puso otra foto, o no se sabe cuál de dos iguales es) no se aplica, no se borra y se
  dice: en el inspector y al hacer el video. La regla está en `materialVigente` (`shared/recortes.ts`), `cambiosDe`
  (`material.ts` de la plantilla) y `vigentes` (`cambiados.py`); los tests comprueban que dan lo mismo.
- **Los archivos.** Una copia en `public/tuyo/`, con el nombre de su contenido (`importarMaterial` de
  `server/biblioteca-medios.ts`); un clip que el navegador no abre siempre, como los de muchos celulares, se pasa a H.264.
  Los que nadie nombra se borran al importar otro, pasado un día: «Deshacer» los encuentra.
- **El render.** `cambiados.al_dia` (en `hacer.py` y en `remate.py`) para si falta un archivo y dice cuál, como el
  export; nunca sale el del estilo en su lugar sin decirlo. Y deja `FUENTES.md` con lo que sale en pantalla. Los cuadros de
  los clips los saca `cuadros_render.cjs` con `con_material.cjs`. Un clip corto se queda en su último cuadro.
- **Un proyecto de antes** se abre de solo lectura hasta que se vuelve a hacer: `plantilla.al_dia` cambia entonces su
  plantilla por la de ahora y guarda la suya en `work/plantilla-antes/`.

**Sumar un estilo:** copiar `material.ts` a su plantilla (es la misma en todas; un test lo comprueba), usar
`conMaterial` y `sinPerdidos` como `Publicidad.tsx`, marcar los huecos en su director, y llamar a `plantilla.al_dia` y
`cambiados.al_dia`.

Lo propio de cada estilo:

- **Misterio y Crimen:** el pie de la foto va en su capa de `texto`, editable, sobre el grano y la viñeta; dentro de la
  foto hablaría de la que ya no está. Se declara la última, para que los ids de las demás capas sean los de siempre.
  Eso es de los proyectos con `escenas.json` (`Crimen.tsx`). Un caso con `expediente.json` lo dibuja `Expediente.tsx`: `Root.tsx`
  lo sabe por sus capas `exp-layer`. Ahí los papeles, los mapas, los planos y los hilos son `adorno`, y todas las letras que
  llevan encima van en capas `tarjeta` o `texto`, cada una en su `data-caja`. Cada pieza del tablero
  es una `tarjeta` con su papel y sus letras, y cada hilo, un `adorno`. Las capas de clase `exp-m` están sobre la mesa y las `exp-c`
  por delante de ella: la cámara es el `transform` de sus dos cajas (`#mundo` y `#cerca`), así que su sitio en la mesa no se cambia. La foto de una ficha y la de una prueba también se cambian; la lupa enseña la misma foto en grande.
- **Política:** solo fotos; el estilo no lleva clips. En sus análisis, el documento fotografiado tampoco es un hueco: su frase
  está marcada en ese papel.
- **Documental:** solo lo que va a cuadro completo, solo o en serie. Las paredes, los trípticos, las tarjetas, las ráfagas,
  las páginas, los posts, los logos y los recortes, no. El color va quemado en el archivo del estilo, así que cada hueco
  lleva su `look` y la plantilla se lo da al archivo del usuario al dibujarlo (`tratamiento.ts`: filtros SVG con las
  cuentas de `ev1_treat.py` y `ev1_clip.py`, y la viñeta como máscara). No se copian el grano de `archive`, la trama de
  puntos ni `recolor`. Las capas que dibujan la entrada llevan `entrada` con su hueco: el mosaico enseña la foto nueva; el
  glitch, y el mosaico de un clip por otro clip, se quitan, y se entra en corte seco. Con `aspecto` (`pantalla`,
  `microfilm`, `proyector`, `luz`) cada foto, clip y dibujo es una capa de material que se mueve con la cámara, la palabra grande y
  la roja son textos, y el sitio (la rejilla, la tira, la sala, la mesa) son adornos. La foto o el clip de una placa se cambia igual, con su
  `look`; los dibujos no.
- **«Video con tu material»:** todas las fotos y los videos, también los del collage. Sus capas son componentes de React:
  `montaje.json` lleva `material` (una fila por sitio) y `huecos`, y `conMaterial` lee esas filas como si fueran clips. El
  hueco sale del archivo del usuario, no de su copia en `public/media/`. No tiene palabras que anclen: el momento es el
  título de la escena o, sin él, su lugar en el plan.

Los que no lo tienen, y por qué:

- **Reel de comedia:** la foto y la pose recortada del usuario son una sola escena, compuesta a medida: cada pose se coloca
  sobre lo que hay en ese fondo, y con otro quedaría en el aire.
- **Video explicativo y Stickman:** las imágenes son texturas y recortes dentro de un mundo 3D, no una capa con su tramo.
- **Datos animados:** lo que se ve son gráficas dibujadas de una tabla; no hay una foto ni un clip que cambiar.
- **Los de clips** (Clips y Novela): cada escena es el clip, y ya se cambia entera en el Editor.
- **El Diff:** su plantilla la afina el usuario a mano y no se toca desde aquí.

### Las capas de «Video con tu material» (S-PRO-2)

Su plantilla no monta HTML ni usa GSAP: son componentes de React que leen `src/montaje.json`. Lleva lo común de
`edicion.ts`, letra por letra (`server/capas-ajuste.test.ts`), y lo suyo después de la marca del fin
(`server/capas-propio.test.ts`):

- **`cambiosDeCapas`** pasa las `capas` del montaje por `conCapas` y lee de vuelta cada texto cambiado y su letra;
  **`lineasConCapas`** hace lo mismo con las líneas de la voz: cada palabra con el tiempo medido de su pieza, las de más
  repartidas en el de la última, y todas corridas con el inicio de la línea. Lo que no cambió se dibuja como siempre.
- **Lo que no cabe ni con la mínima** (`renglonesQueCaben`): solo se dibujan los renglones que caben, con las palabras
  repartidas como las cuenta la regla, y cada uno se corta en el ancho de la caja (una palabra más ancha que ella). No se
  recorta por alto: el marcador de la última palabra y las sombras sobresalen de su renglón y asomaban.
- **El tramo** (`momentoDe`): un texto movido o recortado se ve en los cuadros que dice el Editor. Dentro de su escena va
  con ella; si sale de su tramo, se dibuja sobre todas las escenas, en su sitio: la tarjeta con su fondo y su fundido, y
  el pie de foto en su tira de papel. Al moverlo o acortarlo, en su escena queda el fondo de la tarjeta o la foto sin él.
- **El título de una tarjeta** va con un renglón por palabra: se declara con esos saltos, y al editarlo cada renglón es el
  que escribe el usuario. Los de más texto (título, subtítulo) parten en dos renglones; un pie y una línea, en uno.
- **El título y la línea de la voz** (`renglones_del_titulo` de `hacer.py`): el bloque del título con su subtítulo crece
  hacia arriba, y la línea va justo encima. Con voz, la caja de cada uno declara solo los renglones con que el bloque no
  llega a ella, así que un texto más largo baja de letra y, si ni así, se avisa. En horizontal, un título con subtítulo
  tiene un renglón; en vertical caben los dos de siempre.
- **La entrada de cada escena** (`escenas.<nombre>.entrada`), que el Editor ya ofrecía aquí, también se dibuja.
- Un proyecto de antes sigue de solo lectura hasta que `hacer.py` corra otra vez: cambia su plantilla por la de ahora (la
  suya queda en `work/`).

Lo que falta para los demás estilos (S-\*-2): leer `capas` en su plantilla con la misma regla y pasar a su director
`editables=True`. Lo que falta después: medir de nuevo el tiempo de cada palabra de una línea cambiada (hoy se reparte a
partes iguales en el tramo de su pieza).

### Modos de proyecto

`fuentesDeProyecto` en `server/recortes.ts` distingue:

- **`clips`**: Frutinovela (`clips/esc-*.mp4`), manda su `recortes.json`. El video largo de una novela
  (`novela-clips/scripts/larga.py`) es uno más: copia los clips de sus partes y escribe ese `recortes.json`, con el título de
  cada capítulo como un texto. Sus capítulos salen del montaje: `larga.py capitulos` se corre otra vez si el Editor lo cambia.
- **`post`**: los 12 restantes; la fila de video sale de los MP4 finales de `out/` (`salidaPost = outMp4[0].ruta`).

## El patrón canónico (lo que ya hacen los 6 declarativos)

Para publicidad, video-crimen, video-top, video-politica, video-reddit y video-documental, la declaración se produce así:

1. **El director** (`components/director.py`, con el `Comp.write()` común de `skills/video-base/scripts/comp.py`)
   arma y escribe
   `src/edicion.json` con: `titulo`, `fps`, `ancho`, `alto`, `duracion` (cuadros), `css`, `clips[]`, `videos[]`, `pre`,
   `js` y `escenas[]` (`{nombre, f0, f1}` en cuadros). **No** añade `sonido`.
2. **El `hacer.py`** del estilo, en su paso final, añade el bloque de audio: `edicion["sonido"] = pistas(voz, escenas, total)`
   y lo reescribe.
3. **`skills/video-base/scripts/pistas.py`** es la librería compartida del audio (la usan los `hacer.py` cuyo render final
   mezcla por ffmpeg):
   - `firma(*partes)` → sha1 truncado a 10.
   - `a_public(src, nombre, proyecto)` → copia a `public/sonido/<nombre>-<firma>.wav` (ffmpeg `-ac 2 -ar 48000 -c:a
     pcm_s16le`), borra los viejos del mismo nombre y devuelve `sonido/<nombre>.wav`.
   - `duracion_wav(p)` → segundos (0.0 si falla).
   - `ganancia_musica(voz, desde, dur, ...)` → envolvente de ducking (sidechaincompress).
4. **Re-render sin agente** (`POST /renderizar`): `server/etapas.ts` (`finalDe(card)`) usa
   `skills/<skill>/scripts/final.py`, que para los declarativos llama a `remate.py`. `remate.py` exige que existan
   `src/edicion.json` y `public/sonido.wav`, renderiza con `render.cjs --muted`, mezcla `public/sonido.wav` por ffmpeg y
   devuelve la portada.

Ejemplo mínimo de `final.py`: `skills/publicidad/scripts/final.py`.

La Historia narrada (`video-reddit`) tiene tres directores con la misma declaración: `components/relato.py`, el de los
proyectos con `mundo` (títulos, rótulos, capítulos, giro y cierre como `texto`; chat, nota y cifra como `tarjeta`; el
escenario, su gente y los objetos como `adorno`; fotos y clips como `material`), y los dos que solo vuelven a montar lo que
ya existe: `components/escenas.py` (una escena por parte, sin `mundo`) y `components/director.py` (un solo fondo).

### Publicar las escenas al motor en vivo

La plantilla puede exponer sus escenas reales al monitor con `window.__hermitEscenas`; `leer()` de
`server/motor-pagina.jsx` (aprox. líneas 83-96) las toma si existen. Ya lo hacen los estilos con plantilla (grupo A
y B, F1–F5). Los dos de `clips` no aplican (F6): `video-clips` no tiene plantilla y `frutinovela` monta sus clips sin
exponer escenas.

Esto es para el **monitor en vivo**, no para la declaración del Editor: son dos cosas distintas y hay que hacer las dos.

## Estado por estilo

| Estilo            | Grupo           | Escribe `src/edicion.json`                                          | `final.py` propio           | `__hermitEscenas` |
| ----------------- | --------------- | ------------------------------------------------------------------- | --------------------------- | ----------------- |
| publicidad        | A (declarativo) | Sí (`comp.py` + `hacer.py`)                                         | Sí (`remate.py`)            | Sí                |
| video-crimen      | A               | Sí                                                                  | Sí (`remate.py`)            | Sí                |
| video-top         | A               | Sí                                                                  | Sí (`remate.py`)            | Sí                |
| video-politica    | A               | Sí                                                                  | Sí (`remate.py`)            | Sí                |
| video-reddit      | A               | Sí                                                                  | Sí (`remate.py`)            | Sí                |
| historia-real     | A               | Sí                                                                  | Sí (`remate.py`)            | Sí                |
| video-documental  | A               | Sí                                                                  | Sí (`terminar.py`)          | Sí                |
| video-explicativo | B               | Sí (`escribir.mjs` + `hacer.py`)                                    | Sí (propio)                 | Sí                |
| video-el-diff     | B               | Sí (`hacer.py`)                                                     | Sí (propio)                 | Sí                |
| reel-collage      | A               | Sí (`hacer.py`; en los de antes, `escribir.mjs` + `declarar.py`)    | Sí (`remate.py`)            | Sí                |
| datos-animados    | B               | Sí (`declaracion.escribir` + `hacer.py`)                            | Sí (`remate.py`)            | Sí                |
| mapas-animados    | B               | Sí (`declaracion.escribir` + `hacer.py`)                            | Sí (`remate.py`)            | Sí                |
| por-dentro        | B               | Sí (`declaracion.escribir` + `hacer.py`)                            | Sí (`remate.py`)            | Sí                |
| video-propio      | B               | Sí (`hacer.py`)                                                     | Sí (`terminar.py`)          | Sí                |
| video-stickman    | B               | Sí (`escribir.mjs` + `declarar.py`)                                 | Sí (propio)                 | Sí                |
| video-clips       | clips           | No aplica (sin plantilla; sus filas: `editor/<clip>/recortes.json`) | No aplica (solo `hacer.py`) | No aplica         |
| frutinovela       | clips           | No aplica (el Editor lee su `recortes.json`)                        | No aplica                   | No aplica         |

## Fases

### F0 — Base y contrato (hecha)

- [x] `skills/video-base/MOTOR.md`: el contrato del motor (`momentos.json` → director → render). El agente solo escribe
      `momentos.json` (y `guion.md`); el director determinista produce el resto.
- [x] `skills/video-base/scripts/pistas.py`: la librería del audio (`a_public`, `duracion_wav`, `firma`,
      `ganancia_musica`).
- [x] `skills/video-base/scripts/remate.py`: el "Renderizar" sin agente de los declarativos.
- [x] `server/recortes.ts`: `leerDeclaracion()` y el `GET /api/recortes` en modo `post`.
- [x] `server/motor-pagina.jsx`: `leer()` con `window.__hermitEscenas`.
- [x] Los 6 estilos del grupo A escriben `src/edicion.json` con su `sonido`.
- [x] Este documento.

### F1 — video-explicativo (hecha)

**Por qué es distinto**: sus tiempos, escenas y sonidos viven en **TypeScript** (`plantilla/src/director/guion.ts`), no en
un JSON que Python pueda leer. No se reescribe el director en Python (sería un parche con dos verdades que se separan).

- [x] **Extractor sin duplicar lógica**: `scripts/escribir.mjs` con **esbuild** del proyecto (mismo patrón que
      `server/motor.ts`, `plantilla/vivo.mjs` y `scripts/web.mjs`) que compile `src/director/guion.ts` para Node y vuelque a
      JSON:
  - `TRAMOS_ESCENA` → `escenas[]` (`{nombre, f0, f1}`; `desde`/`hasta` ya están en cuadros).
  - `SONIDOS` (`{f, s: "pop" | "clic" | "barrido"}`) → lista cruda de efectos.
  - `FRASES`/`PALABRAS` (de `tiempo.ts`) → `subtitulos[]` palabra a palabra (una frase por fila, con `s`/`e` en segundos).
  - `PASOS[].tarjeta` (de `guion.ts`, aplanada con `etiqueta()`) → `clips[pieza === 'textos']` (una fila por tarjeta, en cuadros).
  - En un proyecto con `aspecto` (28.F), en vez de esa lista, `CAPAS` (`director/capas.ts`): `titular`, `capitulo-<n>`,
    `txt-<momento>`, `contador` y `cierre`, editables, con cada texto en su `data-k` y su caja en `data-caja` (`edicion.ts`). El Editor
    guarda en `capas` de `public/edicion.json` y la plantilla las lee con `useCapas`. Una copia vieja de la plantilla no trae
    ese archivo y declara lo de siempre.
  - `DURACION`, `FPS`, `ANCHO`, `ALTO` (de `tiempo.ts` y `tema.ts`).
  - Stubs mínimos: `remotion` (`Easing`, `interpolate`, `spring`, `staticFile`, …), `@remotion/google-fonts/*`
    (`loadFont`) y los `src/modelos/*.tsx` + `src/piezas/*.tsx` (sus componentes no se llaman; solo se necesita `CAJAS`,
    que sale del propio `modelos.ts`). `three` y `react` se resuelven nativos.
- [x] **`hacer.py` declara**: tras dejar `src/datos/voz.json`, `public/voz.wav` y `src/datos/momentos.json`, y antes de
      `final.py`, llamar al extractor y escribir `src/edicion.json`:
  - `fps`/`ancho`/`alto`/`duracion`.
  - `escenas[]` del extractor.
  - `subtitulos[]` y `clips[]` del extractor (lo que el render quema: los subtítulos palabra a palabra y los textos).
  - `sonido.voz` = `a_public(public/voz.wav, "voz")`, `desde: 0`, `hasta: DURACION`, `volumen: 1.0`.
  - `sonido.sfx[]` = los `SONIDOS` con `src` de `public/sfx/<s>.wav`, `desde: f`, `hasta: f + duracion_wav(...)` y su
    `volumen`.
  - `sonido.musica` = de `src/datos/musica.json` si existe (la `pista` del usuario o, si es sintetizada, el wav que
    produce `musica.py <segundos> <salida>`), con `volumen` tipo 0.08.
- [x] **Cuidado**: el render del explicativo lee `public/edicion.json` (edición a mano), no `src/edicion.json`; añadir la
      declaración no debe cambiar el render. Verificado: la plantilla lee `public/` por `staticFile` y `./edicion`; la
      declaración es otro archivo.

### F2 — video-el-diff (hecha)

**Por qué es fácil**: su línea de tiempo ya es JSON.

- [x] En `scripts/hacer.py`, después de que `voz/adaptar.py` deje `src/timeline.json` y antes de `final.py`, escribir
      `src/edicion.json` desde ese JSON:
  - `fps` = `linea.fps`; `duracion` = `ceil(linea.duracion * fps)`; `ancho`/`alto` según `linea.formato`.
  - `escenas[]` = los `beats` (`{nombre: "<id> · <tipo>", f0: round(inicio*fps), f1: round(fin*fps)}`).
  - `sonido.voz` = `a_public(public/voz/narracion.wav, "voz")` con `desde`/`hasta` del párrafo.
  - `sonido.musica` = `a_public(public/audio/musica.wav, "musica")`, `volumen` 0.08.
- [x] Publicar `window.__hermitEscenas` en `plantilla/src/Video.tsx` (hoy no lo hace) para que el monitor en vivo también
      vea las escenas.
- [x] `final.py`: sacar `edicion.json` de la huella del render (como `timeline.json`), que lo lee el Editor y no el render,
      para no re-renderizar los tramos al declarar.
- [x] S-DIF-1 (issue 199): lo de encima, el gancho, el sello del programa y los subtítulos del vertical, de solo lectura
      (arriba, en «Los nombres de cada pieza»), escritos con `declaracion.py` de una vez. Un episodio sin nada de eso se
      declara con las mismas claves de antes. Lo prueba `server/declaracion-el-diff.test.ts`.

### F3 — reel-collage (hecha)

Lo de esta lista es de los proyectos de antes, que siguen con su plantilla (`reel-de-antes/`). Los nuevos se declaran en
`escenas.json` y son del patrón A.

- [x] Los cortes viven en `plantilla/src/datos.ts`, que solo lee `public/voz.json`: `PRIMERA_DEL_SKETCH`, `PATADA`,
      `SALE`, `CHOCA`, `CARGA` y `ESCENAS` (gancho/fondo/pared, en fotogramas). `Reel.tsx` los usa desde ahí.
- [x] `scripts/escribir.mjs`: extrae `src/datos.ts` con el esbuild del proyecto (sin dependencias pesadas, sin stubs) y
      vuelca `{fps, ancho, alto, duracion, escenas}` por la salida estándar.
- [x] Declarar `src/edicion.json` (en `scripts/final.py`, que corre al final y es también el re-render), con las escenas
      del extractor y `sonido.voz` = `a_public(public/voz.wav, "voz")`, `desde: 0`, `hasta: DURACION`, `volumen: 1.0`.
- [x] Publicar `window.__hermitEscenas` en `Reel.tsx` desde `ESCENAS`.

### F4 — video-propio (hecha)

**Por qué es fácil**: su línea de tiempo ya es JSON.

- [x] **Reconocido**: la fuente ya es `src/montaje.json` (lo escribe `hacer.py` al medir el plan, con las escenas en
      cuadros y el `sonido` completo: `voz`, `musica` con su `ganancia` y `sfx[]`). El render lo hace `terminar.py` y el
      sonido va dentro de la composición, no como `public/sonido.wav`. Así, en el Editor la fila de video sale del MP4 de
      `out/` (modo `post`), como en el el-diff y el reel-collage.
- [x] `hacer.py` declara `src/edicion.json` desde `montaje.json` (`declarar()`): `escenas[]` (cada escena con su
      `nombre`, que el propio `hacer.py` escribe en el montaje), `videos[]` (cada tramo de video del usuario, con su archivo
      propio en `public/media/` — la fila de video de la declaración, para F7) y el `sonido` tal cual.
- [x] Publicar `window.__hermitEscenas` en `plantilla/src/Montaje.tsx` desde las escenas del montaje.
- [x] S-PRO-1 (issue 359): los subtítulos de la voz van dentro de la composición. `hacer.py` los mide con las funciones de
      `subtitulos.py` (su estilo `propio`) y los deja en `montaje.json` (`subtitulos`: sus medidas en px y sus `lineas`);
      la plantilla los dibuja como antes se quemaban y callan en la tarjeta de cierre. Con los textos, van declarados de
      solo lectura (arriba, en «Los nombres de cada pieza»). `final.py` es `terminar.py` otra vez. Con voz, el bloque
      `subtitulos` va siempre, aunque el plan los quite: un montaje con voz y sin él es de antes, su MP4 puede llevarlos
      quemados, y `final.py` no lo toca. `hacer.py` le pone a ese proyecto la plantilla de ahora. Lo prueba
      `server/declaracion-propio.test.ts`.

### F5 — video-stickman (hecha)

**Por qué es distinto**: sus tiempos y sonidos viven en **TypeScript** (`src/mundo.tsx` con `TT`/`PLANOS`,
`src/Video.tsx` con `DUR`/`SONIDOS`, `src/base.ts` con `FPS`/`W`/`H`), pero —a diferencia del explicativo— cargar
`src/mundo.tsx` ejecuta `montar(FICHA, TT)`, que arrastra `three`, `@react-three/fiber`, `@remotion/three` y el
catálogo 3D. No tiene `hacer.py`: el render es `scripts/final.py` (el de `npm run render`) y el audio va dentro de la
composición (sin `public/sonido.wav`).

- [x] **Reconocido**: escenas = los planos (`FICHA.planos`, `t` en segundos); duración = `DUR = round(TT.FIN·FPS)`;
      efectos = `SONIDOS` (`[segundo, tipo, volumen]`) con los `whoosh` turnándose entre `whoosh`/`whoosh2-4`.
- [x] **Extractor esbuild** (`scripts/escribir.mjs`), como en F1, con los stubs de lo que no hace falta para los
      números: `remotion`, `@remotion/three`, `@react-three/fiber`, `three` y sus ejemplos, las fuentes, y las piezas
      que trabajan al cargarse (`./motor`, `./camara`, `./revisor`, `./dibujo`). Se conservan `base.ts`, `ficha.ts`,
      `palabras.ts` y la superficie de `mundo.tsx`.
- [x] **Escenas sin duplicar**: `mundo.tsx` exporta `ESCENAS` (cada plano hasta el siguiente, el último hasta
      `TT.FIN`), que el extractor lee y el monitor publica; en `Video.tsx`, `EFECTOS` resuelve cada efecto (variante y
      fotograma) y lo usa también el render.
- [x] **Declaración** (`scripts/declarar.py`, que corre el extractor y escribe `src/edicion.json`): escenas, la voz
      (`public/voz.wav`), la música (`public/stickman/sonidos/musica.wav`) y cada efecto, referenciados donde ya están en
      `public/` (el audio va en la composición, no en un `public/sonido.wav`). `SKILL.md` lo pone como paso previo al
      render.
- [x] **Publicar** `window.__hermitEscenas` en `plantilla/src/Video.tsx` desde `ESCENAS`.
- [x] **Letreros y música**: `mundo.tsx` exporta `CAPAS` (las tarjetas `rotulos-<lugar>`) y `musica.ts`, la `ganancia`. Un
      proyecto de antes no los tiene, y su declaración sale byte a byte como salía.

### F6 — video-clips y frutinovela (los dos de clips) (hecha: no aplica)

Confirmado en código: ninguno necesita la declaración; el Editor ya arma sus pistas.

- [x] **frutinovela** (modo `clips`, con `clips/esc-*.mp4`): `GET /api/recortes` solo llama `leerDeclaracion` cuando
      `modo === 'post'` (`server/recortes.ts`, aprox. línea 842), así que en modo `clips` la declaración ni se lee; el Editor
      toma las escenas y el audio de `recortes.json` y de los propios `clips/`.
- [x] **video-clips** (sin plantilla): sus clips van a `out/redes/<n>-<nombre>.mp4` y cada uno es su propio proyecto.
      El gancho y los subtítulos son filas del `recortes.json` que deja `hacer.py` junto a la copia sin textos (issue 371;
      ver «Exportar en modo post» en `editor-clips.md`). Los clips de antes abren en modo `post`, sin esas filas.
- [x] Ninguno escribe declaración ni publica `__hermitEscenas`: `video-clips` solo tiene `scripts/hacer.py` (todo su
      procesado es ffmpeg sobre `cortes.json`) y `frutinovela` no trae scripts (`SKILL.md` + `ejemplos`).
- [x] **Conclusión**: F6 **no aplica**; no se toca. El propio servidor ya lo dice: «Frutinovela (modo `clips`) manda con
      su `recortes.json`, y lo ya guardado no se toca».

### F7 — Servidor: la fila de video desde la declaración (F7.2 y F7.3 hechas; F7.1 decidida que no)

La fila de video de modo `post` sale del MP4 de `out/`; de `videos[]`, `leerDeclaracion` solo saca filas de material de
solo lectura (15.O). Decidida en tres partes:

- [ ] **F7.1 — fila de video desde `videos[]`**: **No se hace** (decidido). `videos[]` se escribe en las declaraciones
      (`comp.py`, `director.py`, `video-propio/hacer.py`), pero el Editor **no tiene pista de video declarativa**:
      `DatosRecortes` (`web/src/recortes-datos.ts`), `RecortesClip` y `LineaDeTiempo.tsx` no leen `videos`. Implementarlo
      sería una **función nueva del Editor** (una pista de video por tramos con archivo propio), no un ajuste del servidor;
      queda fuera de este plan hasta que se pida esa función.
- [x] **F7.2 — textos `ref`**: **Ya funciona** (desde la 15.O, para toda capa del contrato). `leerDeclaracion` mapea
      `clips[pieza === 'textos']` a filas con `ref: true` (la única skill del grupo A que emitía `pieza="textos"` es
      publicidad, que desde la 15.O escribe `texto`); `normalizarTextos` de
      `shared/recortes.ts` preserva `ref`, y el GET los marca como «de referencia» (`server/recortes.ts`, aprox. líneas
      852-854).
- [x] **F7.3 — tests de lógica pura de `leerDeclaracion`**: hechos en `server/recortes.test.ts` (voz con su carril y
      tiempos, música, efectos, la marca `origenClip`, los textos `ref` con su texto plano de HTML, los subtítulos palabra a
      palabra, las escenas cuadros→segundos, el descarte de escena sin nombre, el caso de solo subtítulos y los de `null`).

## Verificación

Tras tocar `skills/`:

- `npm run typecheck`
- `npm test` (un solo test: `node --import tsx --test <archivo>`)
- `npm run comprobar-skills`

Comprobación manual de la declaración de un proyecto:

- Ver el hilo: `npm run hilo -- <id>`.
- Pedir `GET /api/recortes?proyecto=<p>` y confirmar que trae `escenas`, `sonido` (voz/música/sfx) y, cuando aplique,
  textos, subtítulos y `videos[]`.
- Re-render sin agente desde el Editor ("Renderizar") y confirmar que la mezcla sale igual (para los estilos con
  `remate.py`).

## Reglas y lo que no se toca

- Los JSON se escriben con `guardar()` de `server/disco.ts` (temporal y reemplazo), no con `writeFileSync`.
- Lo que se repetiría en dos estilos va a `skills/video-base`.
- La interfaz y los comentarios van en español.
- `public/edicion.json` (edición a mano) no se toca; la declaración es `src/edicion.json`.
- Sin duplicar lógica en dos lenguajes: si el director es TS, se extrae (esbuild); si la fuente ya es JSON, se lee.
- Los 6 estilos del grupo A no se cambian salvo que aparezca un error real.
