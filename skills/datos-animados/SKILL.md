---
name: datos-animados
description: Hace un video de datos animados, vertical (TikTok, Reels, Shorts) u horizontal (YouTube): una cifra que sorprende contada con gráficas que se mueven (barras que se adelantan con los años, tamaños a escala, líneas con sus hechos, mapas por valor, dos contendientes cara a cara, un total partido) o con cosas que se cuentan en un lugar en 3D (autos, casas, focos, gente), voz y subtítulos. Cada número sale de una tabla con su fuente. Úsala cuando pidan comparar países, ciudades, precios o marcas, ver cómo cambió algo con los años, un ranking animado o un video de estadísticas.
---

# Datos animados

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Lee antes su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md), [`VOZ.md`](../video-base/VOZ.md) e
[`IDIOMA.md`](../video-base/IDIOMA.md) (cómo se escribe una cifra). Para un cambio en un video ya hecho,
[`CONVERSAR.md`](../video-base/CONVERSAR.md). Varios a la vez: [`LOTE.md`](../video-base/LOTE.md).

## La esencia

Una pregunta que el espectador se hace, la respuesta que no esperaba y el porqué. La gráfica es la prueba, no el tema:

1. **La pregunta** (0–4 s): concreta y de su vida. «¿Qué ciudad pedalea más?», no «Datos de movilidad».
2. **Lo que se creería**: el que iba primero, lo que parecía obvio.
3. **La sorpresa**: el momento en que los datos lo contradicen. Ahí va la mejor animación.
4. **El porqué**: el hecho que lo explica, marcado en la línea o en otra comparación.
5. **Qué significa para quien mira**, y una pregunta que se pueda contestar con un comentario.

La voz dice **el hallazgo**, nunca lee la tabla: «Cumbre la pasó en 2014 y ya no paró», no «Altaluna 59, Cumbre 64». Dos o
tres cifras por escena, dichas como se hablan. Meta: **de 65 a 90 segundos**, 200 a 230 palabras; con otra `Duración:`, lo
que pida ([`DURACION.md`](../video-base/DURACION.md)). Con `Duración: 65 a 90 s`, `"monetizar": true` en `momentos.json`:
`--revisa` avisa si el guion no da, y `hacer.py` para si la voz o el video terminado se salen.

## Lo que no se negocia

- **Primero los datos.** `datos.json` se escribe antes que el guion, con datos buscados y su página abierta: instituto de
  estadística, organismo internacional, estudio publicado. Nunca de memoria. Lo que dudes, se queda fuera.
- **Nada en pantalla ni en la voz que no esté en `datos.json`.** Una cifra que sale de una cuenta se declara en `cuentas`.
- **Lo que falta, falta.** Un año sin dato va en `null`: la línea se corta y lo dice. No se estima ni se rellena.
- **Una tabla, una unidad y una fuente.** Si dos fuentes miden distinto, son dos tablas y no se mezclan en una gráfica.
- **Que algo pase a la vez no es que lo cause.** Si la fuente no lo afirma, la voz tampoco.
- Las barras y las áreas salen siempre de cero, y la unidad y la fuente están siempre a la vista: de eso se ocupa el estilo.
- Sin logos, banderas ni caras: los nombres bastan. Nada de personas reales generadas con IA.
- El proyecto va en la ruta completa de la línea `Carpeta:` del mensaje. Sin ella, `datos-<tema>`.

## Qué forma va con qué pregunta

| La pregunta | `forma` | Cuándo no |
|---|---|---|
| ¿Quién va primero, y cómo cambió? | `ranking` con `desde` y `hasta`: las barras se adelantan con los años | Si nadie se adelanta: es un `ranking` de un `periodo` o una `linea` |
| ¿Quién tiene más, hoy? | `ranking` con `periodo` (hasta 20 y más filas: la lista pasa de la última a la primera) | Con dos filas: `duelo` o `tamanos` |
| ¿Cuánto más grande es? | `tamanos`: círculos o cuadros a escala | Si se parecen (menos del doble): el ojo no compara áreas, van barras |
| ¿Desde cuándo, y qué pasó ahí? | `linea` con `eventos` | Con menos de cuatro periodos |
| ¿Dónde? | `mapa`: países por su valor, con su leyenda; el que no tiene dato va rayado | Si el lugar no explica nada: un `ranking` se lee mejor |
| ¿Cuál de estos dos? | `duelo`: una ronda por medida, cada una con su tabla | Con tres: `ranking` |
| ¿De qué se compone? | `partes`: un total en trozos | Si las filas no suman un total |
| La cifra sola | `cifra`: enorme, con su sitio entre las demás | Más de una por video le quita fuerza |

La apertura y el cierre van en `tarjeta` (`texto`, `sub`, y una `tabla` si quieres su silueta detrás). Usa **tres o cuatro
formas distintas** por video, y que la segunda responda a lo que la primera deja abierto.

## El aspecto

Uno por video, por el tema (`aspecto` en `momentos.json`). Los tres primeros se distinguen también sin ver bien los colores.
`--revisa` avisa si repites el aspecto, el orden de las formas o el arranque de uno de los últimos: cámbialo. Si el usuario
pidió ese aspecto, o es una `Serie:` que lo conserva, pon `"aspecto_fijo": true` en `momentos.json` y del aspecto no avisa.

| `aspecto` | Se ve | Va con |
|---|---|---|
| `noche` | Azul de noche con una trama de puntos, naranja y azul | Tecnología, energía, ciudades, dinero, espacio |
| `papel` | Papel claro, títulos con serifa, ciruela y azul | Historia, salud, sociedad, educación, ambiente |
| `vivo` | Amarillo con letra gruesa, azul y rojo | Comida, deporte, cultura, curiosidades |
| `mundo` | Una ciudad, un puerto o un campo en 3D, con tantas cosas como dice la cifra | Ciudades, tráfico, dinero, casa, energía, tecnología |

**`mundo` es el recomendado para un reel de esos temas**: lee [`MUNDO.md`](MUNDO.md), que tiene sus formas.
En él, **nunca dos tomas seguidas con la misma composición**. Lo del pie, abajo, es
de los otros tres.

Los subtítulos van en el pie, una franja lisa que está en todo el video y que nada cruza; en su borde avanza lo que va del
video. En vertical el pie es lo que tapan las redes (de 1440 px hacia abajo) y el renglón del subtítulo: el resto, desde 220,
es del título y de la gráfica, con su fuente debajo. En un mapa y en unas partes se destaca cada nombre cuando la voz lo dice
entero, y las líneas llegan a cada periodo al nombrarlo: en el guion, escríbelos como en la tabla. De una gráfica a otra, la nueva se descubre tras un borde de color mientras la de antes sigue a la vista:
no hay un cuadro vacío ni un subtítulo tapado.

## Los archivos

`datos.json`:

```json
{"tablas": {"viajes": {
  "titulo": "Viajes en bicicleta", "unidad": "viajes al año por habitante",
  "fuente": "Instituto X", "url": "https://…", "fecha": "2024",
  "periodos": ["2000", "2010", "2020"],
  "filas": [{"id": "cumbre", "nombre": "Cumbre", "valores": [22, 43.5, null]}]}}}
```

Sin `periodos`, cada fila lleva `valor`. Opcionales: `decimales`, `antes` (`"$"`), `despues` (`" %"`), `total` (para
`partes`). En un mapa el `id` es el código de dos letras del país (`MX`). `fuente` va corta: se ve en pantalla.
`"inventado": true` es solo para una muestra, y el video lo dice todo el tiempo.

`guion.md` es lo que dice la voz. `momentos.json`, lo que se ve en cada palabra:

```json
{"formato": "vertical", "aspecto": "noche", "portada_titulo": "La ciudad que dejó la bici",
 "cuentas": [{"cifra": 4.4, "cuenta": "viajes.cumbre.2020 / viajes.cumbre.2000"}],
 "momentos": [
  {"palabra": "Qué ciudad", "forma": "tarjeta", "texto": "¿Qué ciudad pedalea más?", "tabla": "viajes"},
  {"palabra": "En 2000", "forma": "ranking", "tabla": "viajes", "titulo": "Altaluna iba primera",
   "desde": "2000", "hasta": "2000", "resalta": ["altaluna", "cumbre"]},
  {"palabra": "Mira lo que", "titulo": "Una baja y la otra no para", "hasta": "2020"}]}
```

- `palabra`: las palabras del guion donde entra, en orden (`vez` si se repiten).
- `titulo`: **el hallazgo**, no el nombre de la tabla: «Cumbre la pasó en 2014», no «Viajes por año».
- Un momento **sin `forma`** sigue en la misma gráfica y le cambia algo. Úsalo para que cambie cada 8 s o antes:
  `hasta` (los datos avanzan), `enfoca` (se acerca a unas filas), `ventana` (`linea`: dos periodos), `ronda` (`duelo`),
  `titulo` y `nota`. En un tramo largo el estilo se acerca y se aleja solo.
- Los nombres de las filas, de hasta 35 letras: en vertical van en un renglón con su cifra, y uno más largo se corta.
- `resalta`: los protagonistas, hasta tres. Llevan el mismo color en todo el video; los demás van en gris.
- Una carrera para en cada periodo para que se lea: cuenta al menos 0,6 s de guion por periodo. Con más años de los que
  caben, deja en la tabla uno de cada dos o de cada cinco.
- Por forma: `ranking` (`filas`, `cuantas` hasta 10, `orden`), `linea` (`eventos`: `[{"periodo", "texto"}]`, hasta 4; 3 en vertical),
  `tamanos` (`figura`: `circulo` o `cuadro`), `duelo` (`lados`: dos ids; `rondas`: `[{"tabla", "gana": "menor"}]`, hasta 6; 4 en vertical),
  `cifra` (`fila`), `partes` (`periodo`), `mapa` (`resalta` hasta cinco: van numerados, con su cifra; `enfoca` se acerca a
  ellos). Las fronteras del mapa son las de hoy: no las cuentes como las de otro siglo.
- `corrige`: `{"kumbre": "Cumbre"}`, lo que la transcripción oye mal. No edites `revision/transcripcion.json`: al rehacer la voz se pierde.
- `idioma: "en"` pone en inglés lo que escribe el estilo («Source», «no data») y lee así las cifras del guion.

## Pasos

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Cada uno tiene su composición.

0. **Proyecto.** `python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--vertical]`.
1. **Datos.** Con la línea `Serie:`, el tema es el de su archivo ([`SERIES.md`](../video-base/SERIES.md)). Busca, abre la página y escribe `datos.json`. Anota en `fuentes/investigacion.md` de dónde sale cada tabla.
   Mira qué sorprende antes de escribir: si nada sorprende, cambia la pregunta o dilo.
2. **Guion y momentos.** Con la estructura de arriba. Escribe las cifras como en los datos o con palabras.
3. **`python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta> --revisa`.** Un segundo, sin red ni voz. Dice junto
   todo lo que falla: datos sin fuente, unidades mezcladas, cifras que no cuadran, textos que no caben, una forma que no va
   con sus datos. Una cifra que no pasa se corrige en el guion o se busca su dato: **no se cambia el dato para que pase**.
4. **Voz.** Como diga la línea `Voz:` (`VOZ.md`), en `fuentes/voz/`. Música opcional en
   `public/musica.mp3`: suena baja y se aparta de la voz.
5. **Video.** El mismo comando sin `--revisa`, de fondo: voz, montaje, sonido a −14 LUFS, render y portada. Con
   `Imágenes: con ChatGPT…`, `Imágenes: genéralas con Gemini…` o `Imágenes: genéralas en Google Flow con <modelo>…`, suma
   `--imagenes chatgpt`, `--imagenes gemini` o `--imagenes "<modelo>"` y la portada sale con eso. Sin la línea, la dibuja el estilo con sus datos.
6. **Revisión.** Mira `revision/hoja.png` y `portada.png` ([`PORTADA.md`](../video-base/PORTADA.md)). Que cada título diga lo que
   su gráfica demuestra y que nada importante pase mientras la voz habla de otra cosa.
7. **Entrega.** `out/datos-<nombre>.mp4`, tras `node <base>/scripts/comprobar.mjs`. En horizontal, `portada.png` es la
   miniatura. En la descripción de la publicación van la fuente y su enlace.

En el Editor se cambian los títulos, las notas, la línea de la fuente, los subtítulos y los nombres de cada gráfica (que
siguen pegados a su barra). Las cifras no: cambian en `datos.json`, y se corre `hacer.py` otra vez.

**El proyecto entregado queda limpio**: nada de scripts ni registros sueltos en la raíz ni en `fuentes/`; lo de un solo uso
va a `$TEMP`.
