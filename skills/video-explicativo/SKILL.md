---
name: video-explicativo
description: Hace un video explicativo, vertical (TikTok, Instagram, Shorts) u horizontal (YouTube), sobre cualquier tema y para cualquier propósito. Un solo mundo 3D que la cámara recorre sin cortes, subtítulos con la palabra que suena marcada y el personaje del canal (el perro salchicha u otro), recortado como sticker, que habla y reacciona. Dura lo que pide lo que hay que contar, sin relleno. El usuario graba la voz y el cierre invita a donde él quiera (su Telegram, Instagram, WhatsApp, YouTube…). También hace trucos del huerto, la cocina y la casa que pasan a la vista en 3D. Úsala cuando pidan explicar algo en un video (un proyecto, una noticia, cómo funciona algo, una historia, un truco) o un video con el perro.
---

# Video explicativo

Escribes tres archivos y corres un comando. El guion (`guion.md`), sus pruebas (`fuentes/investigacion.md`) y
`momentos.json`: qué se ve en cada palabra. El director de la plantilla arma solo el mundo 3D, la cámara, el encuadre,
el texto, las poses, los sonidos, la barra de progreso y el cierre, y `hacer.py` hace la voz, renderiza, mide y pone la portada. **No escribas
código ni abras la plantilla**: todo lo que el video necesita se dice en `momentos.json`.

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Los scripts van con el `python` del sistema.

Cuando te pidan un cambio en un video ya hecho, lee antes [`CONVERSAR.md`](../video-base/CONVERSAR.md).

**Si es un truco del huerto, la cocina o la casa** que se hace con las manos y se comprueba mirando (sembrar, regar, guardar, limpiar),
va con `"aspecto": "truco"`: lee [`TRUCO.md`](TRUCO.md), que dice sus tres archivos, y de aquí solo lo que no se negocia, los
pasos y el Editor.

## Lo que el usuario pidió y no se negocia

- **El idioma del video**: con la línea `Idioma: inglés (en)`, lee antes [`INGLES.md`](INGLES.md) (qué lo sigue, en
  [`IDIOMA.md`](../video-base/IDIOMA.md)). Sin ella, en español, como todo lo de aquí.
- **Cada dato es verdadero**, de su fuente primaria, con fecha de corte. Al video solo van cifras primarias o de medios
  serios; una dudosa no se dice.
- **La voz la graba el usuario**, o la generas tú con el proveedor de la línea `Voz:` si el mensaje la trae (AI Studio,
  Fish Audio o ElevenLabs; [`VOZ.md`](../video-base/VOZ.md)). Nada de voces fuera de Hermit.
- **El cierre es el de la marca**: la última frase del guion es `cierre.frase` de `marca.json` (o de la marca de la
  línea `Marca:`), tal cual (si su red no es `ninguna`). La tarjeta del canal la pone el director.
- **El video informa, no aconseja.** Si el tema es de dinero, nada de «compra» o «vende».
- **Nada de emojis**, tampoco en los subtítulos: íconos de Phosphor o imágenes.
- **Ningún modelo 3D se hace dos veces**: los objetos salen de la biblioteca (`modelos.py lista`) o son íconos de
  Phosphor extruidos, y lo nuevo se guarda en la biblioteca (skill [`modelos-3d`](../modelos-3d/SKILL.md)).
- **Derechos:** las fotos de `imagen` entran con su fuente y licencia; nada de personas reales generadas (los modelos
  3D y el personaje son inventados).
- El proyecto va en la ruta completa de la línea `Carpeta:` (sin ella, `explicado-<tema>` en el directorio actual), y en el formato de
  `Formato:` (sin ella, vertical). Con `Formato: horizontal` (1920×1080, para YouTube) es `nuevo.py <carpeta> --formato
  horizontal` y nada más: el director acomoda el texto abajo, el personaje a la derecha (en su esquina
  mientras hay tarjeta) y el mundo a todo el ancho, con la cosa y su tarjeta una al lado de la otra llenando el cuadro, y
  `hacer.py` deja `portada.png` como miniatura de YouTube (la generada con IA o el cuadro del titular a 1280×720; no entra en el video). Si piden el otro formato, es otro video.

## Para que lo vean

Lo que decide si alguien se queda es el guion: el mundo ya se mueve solo. Antes de pedir la voz, léelo como alguien que
va pasando videos y no sabe nada del tema, y ponle de 1 a 10: ¿se detendría?, ¿lo entiende a la primera?, ¿se ríe?,
¿se queda hasta el final?, ¿se lleva algo que no sabía? Lo que no llegue a 9, reescríbelo antes de pedir la voz: es lo
más barato de cambiar.

- **El gancho, en la primera frase**, de menos de diez palabras, sobre algo que todos conocen: el dato que no se cree,
  la promesa que suena demasiado bien. Nada de presentaciones («Hoy te cuento…», «¿Sabías que…?»). «Tu tamal lleva
  cal.» sirve; «Tu tamal lleva cal. Sí, la de pintar paredes.» detiene el dedo. Que contradiga lo que el que mira ya
  cree: «Tu cuchillo te hace llorar» (la culpa no es de la cebolla) detiene; «La cebolla es un arma química» repite
  lo que todos suponen y se pasa.
- **Habla el personaje**, con su actitud: el perro es un salchicha con puro y cadena de oro, de vuelta de todo, que se
  burla de lo que desmiente. **Un remate cada ocho o diez segundos**: las últimas palabras de una frase giran lo que
  venía (una comparación absurda, una exageración, el sarcasmo del perro), y el remate también enseña. «Te mandan un
  informe con gráficos. Gráficos, para tu pelo.» «El agua se hace juntando hidrógeno y oxígeno. Y una explosión.» Una
  broma que no sale del tema, o que lo estira, se va. El que hace reír es una escena que se puede dibujar, con alguien
  que todos tienen (tu tía, tu jefe) o algo que ya vivieron: «les pide dinero a tus contactos» informa; «y tu tía le
  deposita dos mil pesos a tu foto de perfil» hace reír y enseña lo mismo. «Con funda, el calor no sale» → «con funda
  es correr un maratón con chaqueta». Su momento lo enseña (la cifra, los billetes que vuelan). Quién sale lo pide el
  tema (el amigo del grupo, el mesero, tu mamá, el vecino), no estos ejemplos: «no al de tu tía» metida en el café,
  que no tenía que ver, no hizo gracia.
- **Una situación de allá, muy concreta**: del lugar y la gente de `habla` de la marca, con su hora y quién está. «Tu
  cuchillo» enseña; «el cuchillo que heredaste de tu abuela, el que también corta el pan y abre las latas» se reconoce.
  La primera cebolla sacó 7 en «lo vería» y en «divierte» con el usuario: pidió «una situación más específica
  de su país». **El humor es el de `habla`**: si dice humor negro, sin miedo a la muerte, la desgracia y la familia sin
  filtro (la abuela que te heredó el cuchillo y el trauma), nunca contra quien ya la pasa mal.
- **Una idea por frase, frases cortas**, palabras de todos los días, de tú (o como diga `habla` de la marca). Cada cifra
  con números («69 %», «12 días», «$2», «2:17», «1931»): así se comprueba contra su fuente. En pantalla sale igual y la voz
  la dice en palabras (`hablado.py`).
- **Nombra lo que enseñas**: «suelta la niacina», no «suelta la vitamina». El nombre es lo que se lleva y lo que
  repite; sin él, el tamal se quedó en 8 en «enseña». Uno por video, el que alguien repetiría en la mesa; el del
  laboratorio («el receptor TRPV uno») se dice con palabras de todos («un sensor de calor»).
- **No anuncies lo que vas a decir: dilo.** Nada de «Lo peor: …», «Dato curioso: …», «Ahora, la parte buena».
- **El giro**: lo que el que mira creía, y por qué no es así, con la prueba (quién lo dice y cuándo).
- **En cadena**: cada frase abre la pregunta que cierra la siguiente («Entonces cavas un escalón… pero en cuanto te
  asomas, te ven. Entonces…»), en segunda persona y con algo que el que mira ya vivió. Así se queda hasta el final.
- **El final vuelve al principio** (el gancho, ya resuelto) y se ve: su momento repite la tarjeta o la cosa del gancho
  (en el tamal, la frase del gancho cayó en la olla de siempre), luego «Mándaselo a quien…» (a alguien concreto:
  «a quien cree que una trinchera es solo una zanja») y la frase de la marca.

Qué tiene un explicativo que se ve entero, y cómo se califica uno, en [`REFERENCIAS.md`](REFERENCIAS.md).
- **Dura lo que pide**: ~3.4 palabras por segundo (la voz ya acelerada); si piden un largo se cumple
  (`hacer.py --dura` lo cuenta antes de pedir la voz). Con la línea `Duración:`, los segundos son los suyos
  ([`DURACION.md`](../video-base/DURACION.md)).

La forma sale del tema: una historia se cuenta en orden y con tensión; una noticia, lo que pasó primero; un cómo se
hace, el resultado y los pasos; un misterio, la pregunta, las pistas y la respuesta; una estafa, la promesa, el truco y
la prueba que la desmiente. Con la línea `Serie:`, sigue [`SERIES.md`](../video-base/SERIES.md).

## momentos.json

Un momento por idea, cada 2 o 3 segundos de voz (una o dos frases; ninguno de más de 4 s, unas 13 palabras: si una idea
tarda más, se parte en dos con otra tarjeta o la misma cosa que cambia): en la `palabra` que lo dispara, entra su `cosa` (un
objeto 3D), su `tarjeta` (lo 2D, encima de la cosa) y la `pose` del personaje. La cámara va sola de una cosa a la otra;
lo ya dicho se queda atrás, gris. El primer momento es el primer cuadro y la portada: **el protagonista 3D haciendo
ya lo que sorprende** (la masa inflándose, el celular vibrando con el mensaje falso, la burbuja naciendo en el
nudillo), con `anima` o `accion` (pasa a los 0,6 s, con la cámara aún llegando de cerca), una tarjeta corta encima si hace falta (`cifra`, `boton`) y la
pose más fuerte que pida (`susto`, `reojo`, `lentes`). Una foto quieta de entrada no detiene a nadie: un revisor le dio
5 a 7 de «lo vería» a los cinco que abrían con foto. Cada remate, con su pose (`ladra`, `lentes`, `susto`,
`tapa`): la cámara se mete de cerca y el perro entra de golpe. El remate se ve en la escena (la cosa que cambia con su `anima`, la persona que lo vive), nunca en una foto ni un logo: hacer.py lo revisa. **De dos a tres fotos reales por video**,
después del gancho, como prueba (quién lo dice, la cosa real): sin ellas, todo es un ícono genérico.
- **Lo que dice la tarjeta es lo que dice la voz**: la misma cifra, en el mismo momento («la mitad» es `50 %`, no `38`;
  «más de $75» no es `$25+`). Una que no coincide se nota y tumba lo claro.

```json
{
  "aspecto": { "letras": "prensa", "tarjetas": "papel", "cierre": "placa" },
  "paleta": { "oscuro": "#2a1d14", "claro": "#f3ead8", "luz": "#ffb347" },
  "cosas": {
    "sobre": { "modelo": "sobre-mechon", "tam": 1.5 },
    "revista": { "icono": "BookOpenText", "color": "regla" },
    "medico": { "icono": "Stethoscope", "color": "regla" }
  },
  "momentos": [
    { "palabra": "Mándanos un mechón", "cosa": "sobre", "pose": "reojo", "anima": { "mechon": 1 },
      "tarjeta": { "tipo": "boton", "texto": "Enviar mi mechón", "icono": "Scissors", "no": "No lo contestes" } },
    { "palabra": "En 2018", "cosa": "revista", "pose": "lupa", "tema": "claro", "hecho": "H1",
      "tarjeta": { "tipo": "prueba", "icono": "Newspaper", "fuente": "J Allergy Clin Immunol Pract · 2018",
                   "antes": "Análisis de pelo: ", "frase": "pruebas sin probar", "subraya": "sin probar" } },
    { "palabra": "ninguno", "cosa": "sobre", "gris": true, "pose": "pata", "hecho": "H1",
      "tarjeta": { "tipo": "cifra", "valor": "0", "nota": "diagnósticos válidos", "color": "pierde" } },
    { "palabra": "ve al médico", "cosa": "medico", "pose": "feliz" }
  ]
}
```

- **`palabra`**: las palabras de `guion.md` (de una a tres, seguidas y tal cual se escriben ahí), en el orden en que se
  dicen; `vez: 2` si es la segunda vez que salen. Las cifras, con números, como en el guion.
- **`cosas`**: cada una, `modelo` (un id de `modelos.py lista`) o `icono` (un nombre de Phosphor en PascalCase:
  `ShieldCheck`, `Syringe`), con `color` (por significado: `protagonista`, `segundo`, `dinero`, `pierde`, `regla`,
  `ajeno`, `apagado`; o `#rrggbb`, su color de verdad, si se reconoce por él: el queso, `#f7bd2b`), `tam` (metros: 1.6 un modelo, 1.1 un ícono), `props` (las del modelo al entrar) y
  `giro` (grados), `caja` (`[ancho, alto, fondo]`, de un modelo hecho por ti que no mida lo mismo por todos lados: con ella
  se encuadra por su silueta y su tarjeta no queda lejos) y `sale: true` (se va al acabar su momento: lo de un chiste, que no se quede de escenografía). **Un protagonista** (lo que el video explica, mejor un modelo de la biblioteca que un ícono) que
  vuelve en la mitad de los momentos o más y cambia de estado (`anima`, `gris`), y cinco cosas como mucho en todo el
  video, o en cada capítulo de la larga (hacer.py lo exige): una escena que se va armando, no un objeto por idea; verlo transformarse entretiene más
  que un ícono nuevo en cada idea. Un ícono es para lo que se nombra una vez. Un objeto es una sola cosa: el celular
  del mensaje y el de «llama a tu banco» son la misma, y un modelo no hace de otro objeto (un celular no es «la
  pantalla» que se compra). Antes de usar un modelo, di qué ve quien no sabe nada: si no diría lo que dice la voz, no
  sirve (el sueño de después de comer enseñó un tamal en «no del taco», un medidor en «tu reloj» y un vaso de agua en
  «la glucosa»). Usa el ícono de eso (`BowlFood`, `ClockAfternoon`, `Brain`, `Flask`) o, si es el protagonista, hazlo. Lo mismo un
  ícono: si Phosphor no tiene el objeto (un hígado), no va otro que se le parezca (un matraz), va la foto o la tarjeta.
  Lo mismo cada momento: enseña aquello de lo que habla la frase, no un símbolo suelto. «Doce mil quinientos millones
  perdidos en fraudes» con billetes flotando no se entendió (el usuario, 6-nov): es la estafa misma (la caja con el
  Android) con la cifra encima. Un ícono se ve entero, nunca en `detalle`, y contra su fondo: el director le sube el contraste, pero un modelo claro en una escena clara se pierde (la caja del iPhone): ahí va uno oscuro o la escena oscura. Si el modelo dice algo (`mensaje`, `de` y `hora` del celular; `alerta`; `pantalla`), dilo:
  el mensaje falso escrito en la pantalla explica más que la voz.
- **`anima`**: props del modelo que cambian en ese momento, con un resorte (`{ "abierto": 1 }`). **Cada cambio, cuando la voz lo dice y en ese orden**: el gancho no gasta lo que se explica después (los dedos traían la burbuja y los huesos separados desde el primer cuadro, y en «nace una burbuja» no pasó nada); mientras cambia, sin `accion` encima. hacer.py lo revisa; las que tiene cada
  modelo las dice `modelos.py lista`. Lo que animas arranca en 0 si la cosa no lo trae en `props`: si en ese modelo el 0
  no es como se ve siempre (la hogaza con `dorado` 0 es masa cruda), ponlo en `props`. **`gris: true`**: lo desmentido o lo que se acaba se queda gris desde ahí.
- **`tarjeta`**, una de:
  - `imagen`: `src` (en `public/`), `pie` (dos a cuatro palabras) y `fuente`. **Lo real se reconoce más que un
    ícono**: el producto, el anuncio, la página, la persona, el lugar; de dos a tres por video, nunca en los dos
    primeros momentos ni antes de unos 5 s, y se queda 2 s o más. De dónde salen y qué foto: [`FOTOS.md`](FOTOS.md).
  - `cifra`: `valor` (corto y con su unidad: «0», «$200», «8 €», «69 %», «4 cm»), `nota`, `fuente`, `icono`, `color`; `cuenta: [0, 200]` la hace correr.
  - `prueba`: quién lo dijo (su `logo` real, con `logos.py`; si no tiene, un `icono`; y `fuente` con la fecha) y solo
    la frase que importa: `antes`, `frase`
    (subrayada en rojo cuando se dice `subraya`, o al entrar) y `despues`. Diez palabras como mucho.
  - `iconos`: `iconos` (de dos a cuatro) y `color`. `logos`: `logos` (de public/logos).
  - `boton`: `texto`, `icono`; con `no` (palabras del guion), ahí parpadea y se queda rojo: «no se puede».
  - `versus`: `a` ≠ `b`, dos palabras cada uno. `post`: un post de Reddit (`sub`, `fecha`, `titulo`, `votos`).
- **`pose`** (del perro; cambia en ese momento y se queda): `normal` explica · `ladea` pregunta · `arriba` enumera o
  lee · `lado` pasa a lo siguiente · `reojo` algo sospechoso · `lentes` descaro o un truco · `pata` niega o pone un
  límite · `tapa` vergüenza o dolor · `susto` un número que asusta · `triste` algo que se acaba · `feliz` algo bueno ·
  `ladra` un remate fuerte · `acostado` ya no tiene remedio · `lupa` se investiga · `llave` se desbloquea · `billetes`
  dinero que se paga. Una por idea, ni muy seguido ni de más. Un personaje propio tiene las suyas (las dice `hacer.py`
  si una no está).
- **`titular`** (arriba, junto a `paleta`): el gancho, enorme y palabra por palabra en el primer segundo, y la portada
  (en vertical su primer cuadro; en horizontal, la miniatura). Sin él va la primera frase del guion, entera en el primer
  medio segundo (por eso el gancho es una frase corta y sola), con la última palabra del color de la luz: que sea la que
  sorprende («Tu tamal lleva **cal**»). Si esa frase pasa de diez palabras, `hacer.py` para y pide `titular`.
- **`portada_titulo`** (arriba, junto a `titular`): el título de la miniatura, escrito para ella — de 2 a 5 palabras, la
  promesa o la pregunta del gancho, no el tema del video ni una frase entera. Ejemplos: «¿Tu laptop minando?» sí;
  «Video sobre inteligencia artificial» no. Sin él, la portada usa el `titular` si cabe o el título del guion.
- **`tema`**: `claro` u `oscuro`, el fondo desde ahí (en el giro). `paleta`: los dos fondos y la luz, sacados del
  lugar del tema (la oficina de correos en madera y kraft; el laboratorio en blanco y azul).
- **Dirígelo como un set: lee [`CINE.md`](CINE.md) antes de escribir los momentos.** `escenas` (dos a cuatro lugares,
  cada uno con su `luz` y su `fondo`) y en los momentos `escena` (dónde pasa desde ahí), `en` en las cosas (dónde va
  cada una dentro de su escena: se quedan puestas y la escena se arma) y `camara` (`plano`, `angulo`, `lente`,
  `movimiento`, `corte`). Un plano distinto en cada momento importante: sin `camara`, todo es un plano medio que va de
  objeto en objeto, y aburre.
- **`accion`**: lo que la cosa hace una y otra vez desde ese momento hasta que otro suyo pida otra (o `quieta`): `golpea` (el martillo, el sello, el
  metate), `late` (solo un corazón), `tiembla` (lo que hierve, lo que va a romperse), `gira` (una moneda, la
  Tierra) o `salta` (lo que de verdad salta). **Cada movimiento es lo que esa cosa hace en la vida real y lo que dice la
  voz en ese momento**; si no hay uno, ninguno: un celular que late, una gota que salta o un rayo que brinca detrás de
  una foto son «animaciones que no tienen que ver» (el usuario, 6-nov). Lo que ya actúa solo (`actua` en `modelos.py
  lista`: el cuchillo que pica, el corazón, el celular que suena) no lleva `accion`: cambia con `anima`. hacer.py lo
  revisa.
- **`contador`** (arriba: `{ "nota": "golpes" }`, con `color`, `prefijo`, `sufijo`, `decimales`) y **`cuenta`** en los
  momentos: un número vivo bajo el texto que corre de un valor al siguiente («GOLPES 99», la población que baja, los
  metros, los días). Uno por video si hay algo verdadero que se cuenta (el dinero que se va con cada cuota, las señales de
  alarma), desde el primer momento: es lo que más sube «entretiene». Uno inventado (lágrimas 0, 2, 4… 120) baja «enseña». Es un dato como cualquier otro: verdadero,
  o un ejemplo que la voz dice como ejemplo («si tienes $10,000 en la cuenta…»).
- **`hecho`**: de dónde sale lo que ese momento enseña (abajo, «Los hechos»).

Las reglas de lo que se ve en las tarjetas: [`CINE.md`](CINE.md), al final.

## El aspecto

`aspecto` (arriba) son tres elecciones y van las tres: hay que elegirlas por el tema, no por costumbre. Cambian las letras,
el material de las tarjetas y la forma del cierre; el mundo 3D, el personaje y la cámara son los de siempre.

| Eje | Opciones |
|---|---|
| `letras` | `redonda` (cercana, la de siempre) · `cartel` (alta y apretada, la última palabra en una placa: lo que grita) · `prensa` (con remates, subrayada: historia, noticia) · `maquina` (de escribir, marcada como con tinta: archivo, caso, ciencia) · `pincel` (a mano: cocina, calle, humor) |
| `tarjetas` | `limpia` (vidrio de aplicación) · `papel` (recorte con cinta, marcador amarillo) · `tecnica` (plano con sus cotas) · `bloque` (color plano de la luz, sombra dura) |
| `cierre` | `tarjeta` (el perfil de la red) · `placa` (un rótulo) · `boleto` (se corta al suscribirse) · `pantalla` (una franja de lado a lado) |

Los colores salen de `paleta`: la `luz` pinta las marcas, el bloque y el botón, y el texto encima se pone claro u oscuro solo.
`hacer.py` avisa si uno de tus últimos videos ya lleva la misma combinación, y dice cuáles están libres. Si el usuario la
pidió, o es una serie, `"aspecto_fijo": true`.

**Los sonidos salen de lo que pasa** y no se piden: cada tarjeta suena a lo suyo (la cifra que corre, el trazo que
subraya, la foto, el botón que se niega, las cosas que asientan o brotan), el cambio de lugar y el cierre también, sin
repetir la misma toma dos veces seguidas. Hay un tope por minuto (18 en el corto, 12 en la larga) y entre dos iguales pasa un
rato: diez minutos de golpes cansan. Se cambian, se bajan o se quitan uno por uno en el Editor.

## Los hechos

`fuentes/investigacion.md` lleva un apartado por hecho, y `hacer.py` compara con él cada cifra, fecha y cita del guion, de las
tarjetas, del titular y de la portada. Sin esto no hay video:

```
## H1 · La prueba del pelo
- Dato: En 2018 una revista médica revisó los análisis de pelo: 0 diagnósticos válidos.
- Cita: «pruebas sin probar»
- Fuente: J Allergy Clin Immunol Pract, 2018 — https://…
```

- Los `Dato` van en el idioma del video y con números, como el guion. `Dato`, `Cita` y `Fuente` se repiten las veces que haga falta.
- En el momento, `"hecho": "H1"` (o `["H1", "H3"]`). Lo piden `cifra`, `prueba` y `post`, y cualquier tarjeta con un número o una
  cita. En el titular y la portada, `hecho_portada` arriba.
- **Una acusación se cuenta como acusación**: `- Estado: acusación`, y la voz dice quién acusa («según la fiscalía…»). De una
  persona viva, `- Viva: sí` y su `Estado` siempre.
- Cada foto, con de quién es y su licencia: `- Imagen: public/img/fabrica.jpg — Archivo Nacional, dominio público, https://…`.
- El detalle, en la cabecera de [`hechos.py`](../video-base/scripts/hechos.py). Una cifra escrita en palabras no la ve: por eso van con números.
- La voz las dice con palabras y el subtítulo enseña el número. Lo que se lee de dos maneras para antes de la voz y dice qué
  escribir: «12.500» (¿doce mil quinientos o doce y medio?) va `12,500`; «$3M», `3 millones de dólares`; «1/2», `la mitad`.

## La versión larga (8 a 12 minutos, para YouTube)

Si el usuario la pide, `"version": "larga"` arriba. **Es el mismo mundo, recorrido sin un solo corte**: cada capítulo es otra zona
de la fila, con sus cosas, y la cámara viaja de una a la otra pasando por el letrero de la que empieza.

- **`"capitulo": "<título>"`** en el momento que abre cada uno: de 5 a 10, de uno a dos minutos, con títulos de hasta 42 letras. Ese
  momento lleva su `escena`, dura 14 palabras o más (el letrero se lleva unos 2,6 s) y no lleva `tarjeta`. El primero del video
  no enseña letrero: ahí va el gancho.
- **Todo lo de arriba, por capítulo**: un protagonista en la mitad de los momentos o más y que cambia, cinco cosas como mucho y una foto
  real. Ningún momento de más de 40 palabras, y nada de `corte`.
- **Cada capítulo abre una pregunta y el siguiente la contesta**: así se sigue viendo.
- Unas 1,650 a 2,400 palabras (3.4 por segundo). `hacer.py` comprueba la duración con el guion y otra vez con la voz, y deja
  `capitulos.txt` listo para pegar en la descripción de YouTube.
- Se dibuja por partes de un minuto: si se corta, vuelve a correr `hacer.py` y sigue donde iba. Sin
  tarjeta gráfica (4 núcleos) se estiman unos 5 minutos por minuto de video, casi una hora por diez, y unos 3,5 GB de memoria, dure lo que dure.

## Para monetizar

Con la línea `Duración: 65 a 90 s`, `"monetizar": true` arriba (solo en la corta): el video tiene que durar de 65 a 90 s, unas 200 a 230
palabras. `hacer.py` lo comprueba con el guion, con la voz y con el MP4 terminado.

## Los pasos

1. **En un solo mensaje**: `python -B -X utf8 <skill>/scripts/nuevo.py <carpeta>` (con `--formato horizontal` si
   toca, `--marca <nombre>` si el mensaje trae la línea `Marca:` y `--musica` si trae `Música: de fondo`: `final.py`
   le pone entonces música bajo la voz, que baja sola al hablar — la sintetizada, o la pista que `src/datos/musica.json`
   nombre en `{"pista": "<ruta>"}`: si la línea `Música:` trae una pista concreta, su ruta va entre paréntesis y va ahí; si
   dice que elijas de la biblioteca, escoge en esa carpeta la que le va al tema y pon su ruta;
   si es `Música: ninguna`, no pases `--musica` (el video sale sin música); `--imagenes chatgpt`, `--imagenes gemini` o
   `--imagenes "<modelo>"` si trae `Imágenes: con ChatGPT…`, `Imágenes: genéralas con Gemini…` o
   `Imágenes: genéralas en Google Flow con <modelo>…`, y un `--adjunta <ruta>` por
   cada `Imagen adjunta:`: `hacer.py` genera entonces la portada con eso, de fondo mientras renderiza; no la hagas tú)
   en segundo plano (con `run_in_background`);
   `python -B -X utf8 <skill>/scripts/marca.py ver` (con la misma `--marca`);
   `python -B -X utf8 <skill>/../modelos-3d/scripts/modelos.py lista`; y de dos a cuatro búsquedas web a la vez. Si a
   la marca le falta algo, pregúntalo ([`MARCA.md`](MARCA.md)).
   **La pieza central**: si la biblioteca no tiene el objeto que sostiene la historia, encarga su modelado a un
   subagente: [`MODELAR.md`](MODELAR.md). Es lo que más sube un video: con ella, la escena se arma frente al que mira;
   sin ella, son íconos sueltos.
   **Prefiere las piezas que actúan** (`modelos.py lista` dice «ACTÚA con `<prop>`»): de protagonista, encendidas desde
   el primer momento, el video tiene una acción que no para (el cuchillo que pica, el corazón que late). Si el tema pide
   comparar (con filo y sin filo, antes y después), una pieza que enseñe los dos lados a la vez con su contador
   (`duelo-cuchillos`) se lee sin sonido.
2. **Una lectura más, si hace falta** (la fuente primaria de la cifra que lo sostiene), todas a la vez. Con eso basta:
   no investigues más de dos rondas, y en una serie tampoco: el tema es el primero que cumpla lo que pide, del banco o
   de la primera ronda de búsquedas, no el mejor posible (elegir entre muchos se comía de 2 a 4 minutos y el doble de
   costo). La segunda ronda es solo para la fuente primaria y las fotos del que elegiste.
3. **El guion lo escribe el subagente `guionista`** (Opus, solo escribe: Agent con `subagent_type: "guionista"`, sin
   `model` ni `effort`, aunque el mensaje traiga la línea `Subagentes:`: va en Opus a propósito, que es lo que mejora
   el guion), siempre que tu lista de agentes lo traiga; solo si no está, lo escribes tú. Pásale en unas doce
   líneas lo que necesita y nada más: los datos que vas a usar con su fuente, la marca (`habla` y la frase del cierre),
   los segundos y las palabras (3.4 por segundo), la ruta `<proyecto>/guion.md` con su formato (`# Título de dos a
   cinco palabras`, la línea `Corte de datos: …` y el texto en párrafos) y las reglas de «Para que lo vean» copiadas tal
   cual. Espéralo (unos 30 s): al usuario le gustó más su guion que el del agente solo (el chile, 6-nov), y con solo
   Write arranca con poco contexto (un subagente general cargaba 38 mil tokens para escribir 100 palabras).
   Luego, **en un solo mensaje**, con Write: `fuentes/investigacion.md` (la fecha del corte y un apartado por hecho, como en «Los hechos»; corto), `terminos.txt` (los nombres del tema, uno por renglón, para el
   transcriptor) y `momentos.json`; los logos que pida, con `python -B -X utf8 <skill>/scripts/logos.py
   <nombre>=sitio:<dominio>…` (todos en una llamada), y sus imágenes con `imagenes.py`. Corre `python -B -X utf8
   <skill>/scripts/hacer.py --revisa` (sin fondo, un segundo) hasta que diga ✓: dice todo lo que falla de una vez, y
   cada ✗ con hacer.py de fondo te cuesta tres vueltas. Luego `python -B -X utf8 <skill>/scripts/hacer.py --studio <Voz> --dura <los segundos que pidieron>` (`<Voz>` es el valor de la línea `Voz:`, tal cual: `Fola`, `fish:<id>` o `elevenlabs:<id>`)
   **en segundo plano** desde la carpeta del proyecto (sin `Voz:`, dale el guion al usuario para que lo grabe y, con su
   audio, `hacer.py --audio <archivo>`). Si lanzaste la pieza central, corre `hacer.py` cuando el subagente te avise
   que su primera versión compila. Termina tu mensaje: te avisa al terminar (~3 min). Mientras, no esperes con
   `sleep` ni lo vigiles.
4. **Si dice ✗**, arregla lo que dice y vuelve a correrlo de fondo, sin `--studio` si el guion no cambió (la voz se
   guarda). Si dice ✓, mira `revision/hoja.png` (un cuadro cada 1.5 s) y `portada.png`: que cada momento enseñe lo que
   se dice, que nada se tape ni se corte y que se entienda sin sonido. Otro render cuesta minuto y medio: solo si algo
   se tapa, se corta o queda vacío, y todo en una vuelta (lo que solo podría verse un poco mejor, no). Un
   ✘ de movimiento o de parpadeo es del director: no lo busques, entrega y díselo al usuario.
5. **Entrega**: la ruta de `out/<carpeta>.mp4`, el enfoque en una línea, cuánto dura y que el audio no lo oíste. Si
   hiciste la pieza central al vuelo, avísalo: «El <objeto> no estaba en la biblioteca: lo hice al vuelo y se ve
   menos pulido; si va a volver a salir, que se pula en Modelos 3D». Nunca dejes un video sin su pieza porque no estaba.
   Lo que el usuario puede retocar después lo dice «En el Editor», abajo.

Si algo que el video necesita de verdad no cabe en `momentos.json` (una pieza 2D que no hay), se escribe a mano como
explica [`KIT.md`](KIT.md), y díselo al usuario: falta en el director.

El proyecto entregado queda limpio: los scripts de un solo uso van a `$TEMP` o se borran al usarlos — nada de `.py`,
`.log` ni temporales sueltos en la raíz ni en `fuentes/`. `hacer.py` ya recoge lo que sus pasos generan (`voz16k.wav`,
los `.huella` de deduplicación); lo que quede fuera de eso es tuyo y se limpia.

## En el Editor

El usuario abre el video en la pestaña Video del hilo. El MP4 de `out/` es un solo clip, y sus pistas salen de
`src/edicion.json`, que escribe `hacer.py`.

**Se cambia en el Editor:**

- **La entrada de cada escena** (corte, desenfoque, destello o fundido), en el panel de la escena. Va a
  `public/edicion.json` (`escenas`) y la plantilla la dibuja (`entradaEn` de `plantilla/src/edicion.ts`).
- **Los subtítulos**: sus palabras y sus tiempos, y su estilo (tamaño, color, fuente, corrimiento y color de la caja),
  en la pieza «Subtítulos». Van a `public/edicion.json` (`subtitulos`) y el render los vuelve a dibujar.
- **Los textos de un video con `aspecto`**: el titular, los letreros de los capítulos, las tarjetas y el cierre, cada uno en su
  pieza: su texto y desde cuándo hasta cuándo sale. Van a `public/edicion.json` (`capas`). Si lo nuevo es más largo, la letra se
  achica hasta un mínimo que se lee; lo que ni así cabe se corta.
- **El audio**: la voz, la música y cada efecto son pistas aparte (`dec-voz`, `dec-musica`, `dec-sfx-<n>`), con su
  volumen, sus fundidos y dónde suenan.
- **La portada.**

«Exportar» vuelve a renderizar con `scripts/final.py` si cambió algo de `src/` o `public/`, y luego arma el MP4 con
las pistas.

**De solo lectura:** el mundo 3D, el personaje, los objetos y la cámara, que van dentro del MP4, y las tarjetas sin texto (`iconos`, `logos`,
`pieza`). Otra tarjeta es otro `momentos.json` y otro `hacer.py`. En un proyecto de antes, sin `aspecto`, ninguna tarjeta se
cambia: se ven y se eligen en su fila, y el video se vuelve a dibujar como era. Con las pistas ya guardadas, «Exportar» las mezcla tal cual: la música sin
la bajada bajo la voz que le pone `final.py` (`musica.py --poner`), y todo sin el master de −14 LUFS. En la larga
la voz, los efectos y la música ya van en una sola mezcla masterizada, `public/sonido.wav`.

**Con el MCP `editor`.** Lo que cambias tú de esa lista va por el MCP `editor`, nunca a mano en `recortes.json`:
`timeline_leer` y luego `timeline_acciones` con `setVolume` (y su `ducking`), `setFade`, `move` o `delete` sobre el
`audioId` de la pista, o `setCover` con una imagen de la carpeta del proyecto. El MCP no tiene acción para la entrada
de escena ni para los subtítulos: eso lo cambia el usuario en el Editor. No escribas `public/edicion.json` a mano: es
su edición.
