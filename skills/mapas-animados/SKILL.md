---
name: mapas-animados
description: Hace un video de mapas animados, vertical (TikTok, Reels, Shorts) u horizontal (YouTube): una historia contada por una cámara que viaja sobre un solo mapa, con territorios que crecen y se encogen con los años, rutas, flujos a escala, frentes que se mueven, lugares con su tarjeta y países comparados a su tamaño real, con voz y subtítulos. Cada fecha y cada frontera lleva su fuente. Úsala cuando pidan contar con un mapa un imperio, una guerra, un viaje, una ruta de comercio, por qué una frontera está donde está o cuánto mide de verdad un país.
---

# Mapas animados

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Lee antes su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md), [`VOZ.md`](../video-base/VOZ.md) e
[`IDIOMA.md`](../video-base/IDIOMA.md). Para un cambio en un video ya hecho, [`CONVERSAR.md`](../video-base/CONVERSAR.md).
Varios a la vez: [`LOTE.md`](../video-base/LOTE.md).

## La esencia

**El mapa es el escenario, no una toma.** La cámara vuela de un lugar a otro sin cortar, y todo pasa encima: lo que crece, lo
que viaja, lo que choca. Se cuenta una historia, no una lista de fechas, en cuatro partes (`guion.md`):

1. **`## Pregunta`**: la primera frase, de hasta 12 palabras, se dice en tres segundos y se lee desde el primer cuadro.
   «¿Por qué dejó de crecer el imperio de Roma?», no «Historia de Roma».
2. **`## Cambio`**: lo que pasó y no se esperaba, en el mapa.
3. **`## Causa`**: por qué. Un río, un paso, el trigo, una derrota: algo que se pueda señalar.
4. **`## Huella`**: lo que quedó, hasta hoy si se puede.

`## Causa` puede ir antes que `## Cambio`; empieza siempre la pregunta y acaba la huella. La voz dice lo que el mapa no puede:
nunca «aquí vemos».

## Lo que no se negocia

- **Primero los hechos.** `mapa.json` se escribe antes que el guion, con la página de cada fuente abierta: nunca de memoria.
  Cada lugar, territorio, ruta, flujo, frente y hecho lleva su `fuente`. `--revisa` no deja
  pasar una cifra, un mes ni una cita entre comillas que no estén ahí.
- **Las fronteras de otro tiempo son aproximadas** y el estilo lo dice en pantalla. Compara la que uses con otra fuente. La que
  dibujas tú (`forma`) sale de un mapa publicado que citas, nunca a ojo.
- **Una zona en disputa se cuenta como disputada.** Con las fronteras de hoy sale rayada y con su nombre. La voz dice quién la
  reclama y quién la controla, sin dar la razón a nadie. La lista no está completa ([`LEEME.md`](assets/fronteras/LEEME.md)):
  búscalo si tu historia pasa por una.
- **La licencia pide el crédito.** Con fronteras del pasado, el texto de la publicación lleva la línea de `FUENTES.md` sobre
  Cliopatria. Dásela al usuario en la entrega.
- Que algo pase a la vez no es que lo cause. Si la fuente no lo afirma, la voz tampoco.
- Sin banderas, escudos ni logos. Ninguna persona real hecha con IA. Una foto, solo con licencia que deje usarla y venderla.
- El proyecto va en la ruta completa de la línea `Carpeta:`. Sin ella, `mapas-<tema>`.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Cada uno se compone para su cuadro.

- **`Formato: vertical`** (1080×1920): la corta, de 65 a 90 s y 200 a 230 palabras, con cuatro tratamientos o más. La portada va
  de primer cuadro.
- **`Formato: horizontal`** (1920×1080, YouTube): la larga, de 4 a 12 min, con cinco tratamientos o más y tres `capitulo` o más.
  `portada.png` es la miniatura y `capitulos.txt`, los tiempos para la descripción.

Si el usuario pide otra cosa, `"version": "larga"` o `"corta"`, y `"dura": 300` si pide unos segundos. Con `Duración: 65 a 90 s`
([`DURACION.md`](../video-base/DURACION.md)), `"monetizar": true`: `hacer.py` para si la voz o el video miden otra cosa.

## El aspecto

Uno por video, por el tema: `--revisa` avisa si repite el aspecto o el orden de uno de al lado. Si lo pidió el usuario o es una
serie, `"aspecto_fijo": true`. Se distinguen también sin ver bien los colores: cada territorio lleva además su trama.

| `aspecto` | Se ve | Va con |
|---|---|---|
| `atlas` | Una carta grabada: relieve a buril, olas, dobleces y rosa de los vientos, con letra con serifa | Exploraciones, comercio, historia de hace siglos |
| `noche` | Relieve de noche con la luz de un lado, niebla y lumbres, en ámbar y azul | Guerras, imperios, poder, tecnología |
| `cartel` | Capas de papel recortado con su sombra, colores llenos y letra enorme | Curiosidades, comparaciones, países de hoy |

## `mapa.json`: lo que se sabe

```json
{"fuentes": {"livius": {"nombre": "Livius.org, Hannibal", "url": "https://…"},
             "clio": {"nombre": "Cliopatria, Seshat Global History Databank", "url": "https://doi.org/10.1038/s41597-025-04516-9"}},
 "lugares": {"cannas": {"nombre": "Cannas", "lon": 16.13, "lat": 41.3, "fuente": "livius"}},
 "territorios": {"roma": {"nombre": "Roma", "de": "Roman Republic", "fuente": "clio"}},
 "rutas": {"anibal": {"nombre": "La marcha de Aníbal", "medio": "caballo", "fuente": "livius",
   "paradas": [{"lugar": "cartagena", "fecha": -218}, {"lugar": "cannas", "fecha": -216, "por": [[4.8, 44.1], [9.6, 45]]}]}},
 "flujos": {"trigo": {"nombre": "El trigo de Roma", "unidad": "meses de pan al año", "fecha": "siglo I", "fuente": "josefo",
   "tramos": [{"de": "cartago", "a": "roma", "valor": 8}]}},
 "frentes": {"britania": {"nombre": "La frontera de Britania", "fuente": "heritage",
   "bandos": [{"nombre": "Britania", "en": [-1.7, 54.3]}, {"nombre": "Caledonia", "en": [-4.2, 57.1]}],
   "lineas": [{"fecha": 122, "puntos": [[-3.3, 54.9], [-1.5, 55]]}, {"fecha": 142, "puntos": [[-4.5, 55.9], [-3.5, 56]]}]}},
 "hechos": [{"id": "h1", "dato": "Una emboscada acaba con tres legiones en el año 9", "fuente": "tacito"}],
 "imagenes": {"fuentes/imagenes/plano.jpg": "Archivo X, dominio público, https://…"}}
```

- **Un punto es `[longitud, latitud]`** en grados: el oeste y el sur, negativos. Cópialo de un nomenclátor.
- **Una fecha** es un año (`-218` es antes de Cristo; no hay año 0), `"1916-02"` o `"1519-09-20"`. Pon la que se sabe.
  De camino entre dos fechas, la pantalla dice de cuándo a cuándo («sep 1519 – mar 1520»); la exacta sale al llegar.
- **Un territorio** sale de una de cuatro cosas: `de`, un Estado del pasado con todas sus fechas (búscalo en inglés con
  `python -I -B -X utf8 <skill>/components/pasado.py <palabra>`); `paises`, los de hoy por su código (`["BO", "PE"]`); `forma`, tus
  puntos; o `etapas`, una lista de `{"ano", "de"|"paises"|"forma", "fuente"}` para armarlo a mano. `area` (`{"km2", "fuente"}`)
  si la voz dice cuánto mide. Un Estado que cambió de nombre es uno solo: `"de": ["Roman Republic", "Roman Empire"]`. Los datos
  pintan a veces a un aliado como propio: compáralos, y `"salta": [-212]` deja la forma anterior en vez de la de ese año.
- **Una ruta** lleva `medio`: `barco` (a vela; con fecha de 1850 en adelante, de vapor), `vapor`, `galera`, `avion`, `tren`, `camion`, `caballo`, `caravana`, `pie`, `ejercito` (de Roma) o
  `hueste` (cualquier otro). Es una maqueta que gira con su rumbo. Si van varios, `van` (de 1 a 9), y en la parada donde se pierde
  alguno, `quedan`: `"van": 5` y luego `"quedan": 4, "pierde": "naufraga"` (o `deserta`, `arde`, `queda`: cada una se ve
  distinta). La fuente tiene que decir cuántos y cómo; si no lo dice, no se enseña la pérdida. `por` son los puntos por donde
  pasa antes de llegar a esa parada: sin ellos, un barco cruza la tierra (`--revisa` avisa). Los 180 grados se cruzan solos.
- **Un frente**: `en` es un punto del lado de cada bando; `batallas`, ids de `lugares`. Con `"muro": true`, si lo fue de verdad, se
  levanta sobre el mapa, y lo guarda el primer bando.
- **`hechos`**: todo lo demás que dice la voz, con sus cifras.

## `momentos.json`: lo que se ve en cada palabra

```json
{"formato": "vertical", "aspecto": "atlas", "portada_titulo": "No fue Magallanes",
 "momentos": [
  {"palabra": "quién", "ruta": "vuelta", "titulo": "¿Quién dio la primera vuelta al mundo?"},
  {"palabra": "Filipinas", "lugar": "mactan", "cuando": "Abril de 1521", "texto": "Magallanes muere aquí", "con": ["vuelta"]}]}
```

`palabra` es la del guion en que entra, en orden (`vez` si se repite). Cada momento lleva **un** tratamiento:

| Tratamiento | Qué cuenta | Lleva |
|---|---|---|
| `"territorio": "roma"` | Crece o se encoge con los años; hasta tres a la vez | `desde`, `hasta` (años) |
| `"ruta": "anibal"` | Alguien viaja y la cámara lo sigue | `desde`, `hasta` (paradas) |
| `"flujo": "trigo"` | Lo que va de un lugar a otro, con el grosor a escala | |
| `"frente": "britania"` | La línea entre dos bandos se mueve | `desde`, `hasta` (fechas) |
| `"lugar": "mactan"` | La cámara baja y se ve el lugar por dentro | `cuando`, `escena` |
| `"lugar": "cannas"` | O el lugar con su tarjeta, si no hay qué dibujar | `cuando`, `texto`, `foto`, `km` |
| `"recuento": {"de": 240, "quedan": 18, "que": "hombres"}` | Cuántos eran y cuántos quedan, uno a uno | `hecho` con las dos cifras |
| `"lugares": ["roma", "atenas"]` | De 2 a 15 lugares con su nombre | |
| `"comparacion": {"este": "roma@117", "sobre": "BR"}` | Uno viaja y se pone encima de otro, a su tamaño real | |
| `"foto": "fuentes/imagenes/x.jpg"` | Una foto o un documento, anclado a su lugar | `en` (el lugar), `pie` |
| `"texto": "Nadie lo esperaba"` | Una idea a lo grande, con el mapa detrás | `sub`, `hecho` si lleva una cifra |
| `"capitulo": "El pan de Roma"` | Abre un capítulo (la larga) | |

Además, en cualquiera: `titulo` (**lo que pasa**, no el nombre del tema: «Aníbal entra por el norte»), `nota`, `con` (otros
territorios, rutas o lugares, apagados, para situarse: `["roma@117"]`), `vista` (lugares o países que también deben caber),
`fronteras` (`"hoy"` o `"ninguna"`; en una historia de otro tiempo no salen las de hoy) y `hecho` (el id cuya fuente se enseña).

La cámara se acerca sola a lo pequeño (un canal de 80 km, un puerto y su ciudad, un país como Andorra) hasta que se lee. En una
tarjeta de `lugar` dile cuánto mide con `km` (`80`). Un territorio de otro tiempo no se acerca más: sus fronteras son aproximadas.

**`escena`** arma un lugar con maquetas: `{"suelo": "playa", "piezas": {"palmera": 6, "guerrero": 30, "bote": 2, "nao": 3}}`, hasta 90.
`suelo`: `playa`, `mar`, `estrecho`, `isla`, `puerto`, `campo`, `nieve` o `frontera`. Las piezas:

- gente: `guerrero`, `germano`, `arquero`, `soldado`, `marinero`, `capitan`, `legionario`, `enemigo`, `estandarte`; `elefante`, `camello`,
  `caballo`, `caravana`; en el agua, `nao`, `galera`, `balangay`, `bote`;
- lo que hay: `palmera`, `arbol`, `pino`, `clavero`, `mata`, `roca`, `choza`, `casa`, `templo`, `tienda`, `muralla`, `torre`, `muelle`,
  `hoguera`, `saco`, `barril`, `fardo`, `clavo`; al fondo, `cerro`, `montana`, `volcan`, `hielo`, `tempano`.

Con `hora` se dice la luz: `atardecer` (si no pones nada), `tormenta` (llueve) o `noche`. Una batalla de día no va con luna.

Cada una se pone sola en su sitio; dos ejércitos, frente a frente. Es un dibujo del lugar, no una foto de lo que pasó: pon solo lo
que la fuente dice que había, y no digas un número por cuántas figuras salen.

- El primer momento es un mapa con `titulo`: la pregunta. Abre con lo más fuerte de la historia, y ya en marcha.
- Un momento dura de 3 a 11 s en la corta y hasta 16 en la larga; `texto`, `foto` y `capitulo`, la mitad.
- **Lo que se nombra se ve cuando se nombra.** El que viaja llega a cada parada con la palabra de la voz: parte los momentos
  para que cada lugar suene en el suyo. `--revisa` avisa del que suena en el de al lado.
- Un territorio que se llama como su capital («Roma») lleva el nombre sobre ella; donde sale la ciudad, va sin él.
- **Casi todo pasa en el mapa.** Nunca dos tarjetas de texto seguidas, ni un `texto` junto a un `lugar`: si alguien se mueve o
  una tierra cambia de manos, va con su `ruta` o su `territorio`. Un `texto` en la corta; en la larga, uno cada dos capítulos.
- **Cambia de distancia**: mundo, región, costa y un lugar por dentro. `--revisa` avisa de tres seguidos a la misma.
- Una comparación o un `lugar` entre dos territorios evita que todo sea el mismo dibujo creciendo.
- `idioma: "en"` pone en inglés lo que escribe el estilo y lee así las cifras del guion.
- `corrige`: `{"mactan": "Mactán"}`, lo que la transcripción oye mal.

## Pasos

0. **Proyecto.** `python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--vertical]`.
1. **Investigación.** Con la línea `Serie:`, el tema es el de su archivo ([`SERIES.md`](../video-base/SERIES.md)). Busca, abre la página y
   escribe `mapa.json`. En `fuentes/investigacion.md`, de dónde sale cada cosa, con qué otra fuente la comparaste y cuál no pudiste abrir. Si nada
   sorprende, cambia la pregunta o dilo.
2. **Guion y momentos.** Con las cuatro partes de arriba.
3. **`python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta> --revisa`.** Unos segundos, sin red ni voz. Dice junto todo lo
   que falla, hasta los nombres que no caben en el mapa. Lo que no pasa se corrige en el guion o se busca su fuente: **no se
   cambia el dato para que pase**.
4. **Voz.** Como diga la línea `Voz:` (`VOZ.md`), en `fuentes/voz/`. Música opcional en `public/musica.mp3`: suena baja y se aparta.
5. **Video.** El mismo comando sin `--revisa`, de fondo: voz, montaje, sonido a −14 LUFS, render y portada. Con
   `Imágenes: con ChatGPT…`, `Imágenes: genéralas con Gemini…` o `Imágenes: genéralas en Google Flow con <modelo>…`, suma
   `--imagenes chatgpt`, `--imagenes gemini` o `--imagenes "<modelo>"` y la portada sale con eso. Sin la línea, la dibuja el
   estilo con su mapa.
6. **Revisión.** Mira `revision/hoja.png` y `portada.png` ([`PORTADA.md`](../video-base/PORTADA.md)): que se entienda sin sonido, que lo que
   se mueve sea lo que dice la voz y que cada frontera sea la de su año.
7. **Entrega.** `out/mapas-<nombre>.mp4`, tras `node <base>/scripts/comprobar.mjs`. Dale al usuario `FUENTES.md` para la
   descripción, con el crédito de las fronteras.

En el Editor se cambian los títulos, los nombres del mapa (que siguen pegados a su lugar), las tarjetas, los subtítulos y las
fotos. Las fronteras, las rutas y las fechas no: cambian en `mapa.json`, y se corre `hacer.py` otra vez.

**El proyecto entregado queda limpio**: nada de scripts ni registros sueltos en la raíz ni en `fuentes/`; lo de un solo uso
va a `$TEMP`.
