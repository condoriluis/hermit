---
name: novela-clips
description: Hace una novela en 3D, vertical (TikTok, Reels, Shorts) u horizontal (YouTube), de un minuto o dos, con un elenco a elegir, que son frutas con cuerpo humano (frutinovela), lenguajes y herramientas de programación con cabezas de diseño propio (devnovela) o personajes del usuario. Hablan con sus propias voces y todo se genera en Google Flow con las cuentas del usuario. Los mismos personajes en todos los clips, un conflicto en el primer segundo y un final que pide la siguiente parte. Úsala cuando pidan una novela, una frutinovela, una devnovela, otro capítulo, la parte 2 de una que ya se hizo o juntar varias partes en un video largo.
---

# Novela

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Lee su [`NOVELA.md`](../video-base/NOVELA.md)
(el proceso completo de las novelas de clips), su [`LEEME.md`](../video-base/LEEME.md) (los errores ya vistos) y su
[`FLOW.md`](../video-base/FLOW.md) antes de empezar. Si te escriben sobre un video que ya existe, lee
[`CONVERSAR.md`](../video-base/CONVERSAR.md).

## El elenco, antes que nada

Quiénes son los personajes decide cómo se ven, qué se prohíbe y qué drama viven. Cada elenco tiene su archivo: lee
**solo el del elegido**.

| Elenco         | Qué es                                | Su archivo                                             | Sus personajes                    |
| -------------- | ------------------------------------- | ------------------------------------------------------ | --------------------------------- |
| `frutas`       | Frutas con cuerpo humano              | [`elencos/frutas.md`](elencos/frutas.md)               | `../frutinovela/personajes/`      |
| `herramientas` | Lenguajes y herramientas de programar | [`elencos/herramientas.md`](elencos/herramientas.md)   | `../devnovela/personajes/`        |
| `propio`       | Los personajes del usuario            | [`elencos/propio.md`](elencos/propio.md)               | `../novela-clips/personajes/`     |

Cuál es, en este orden. El primero que lo diga manda:

1. `elenco.json` en la carpeta del proyecto: ya se eligió. Un hilo que se retoma no lo vuelve a preguntar.
2. La línea `Elenco: <id> (<archivo>)` del mensaje.
3. La novela que se continúa: el `elenco.json` de la parte anterior. Una de antes no lo tiene, y lo dice la carpeta
   donde está: `frutinovela` es `frutas` y `devnovela` es `herramientas`.
4. Lo que pide el mensaje, si no deja duda («una novela de frutas»).
5. Si nada lo dice, pregúntalo en un mensaje, con los tres, y espera la respuesta. Antes de saberlo no escribas el guion
   ni generes nada.

En cuanto lo sepas, y antes del guion, guárdalo en `elenco.json` de la carpeta del proyecto, `{ "elenco": "<id>" }`,
también si venía en el mensaje. En una novela nueva, con su mundo (abajo).

**Sus personajes viven siempre en la carpeta de la tabla**, contada desde la carpeta donde arrancas (la que contiene los
proyectos), aunque el proyecto esté en otra: donde [`NOVELA.md`](../video-base/NOVELA.md) dice `personajes/`, es esa. Ahí
están los de todas las novelas de ese elenco, con su `ELENCO.md`. **Antes de dibujar a uno, busca ahí si ya está**, y
úsalo como es: manda su renglón, aunque la guía de ahora diseñe de otra manera. No muevas, no renombres ni copies esa carpeta;
si no existe, créala.

## El mundo

De qué están hechos los lugares, con qué luz y con qué colores: cinco mundos descritos en [`MUNDOS.md`](MUNDOS.md), para
cualquier elenco. Elige uno por el conflicto de la historia y guárdalo en `elenco.json` (`"mundo"`). Otra parte lleva el de la
primera; una novela de antes, que no lo tiene, sigue sin él.

**Antes de pedir el primer clip**, con el guion y los `dialogos/` escritos:

```
python -I -B -X utf8 <skill>/scripts/revisar.py --en <carpeta del proyecto> [--dura <segundos pedidos>]
```

Avisa si el mundo es el de un video de al lado, si abre tarde o saludando, si nadie sale en primer plano, si alguien cambia de lado, si las escenas repiten lugar y plano, si a un personaje se le describe de dos
maneras, si todas las escenas duran lo mismo y si las líneas no dan para lo que tiene que durar. Arreglarlo ahí no cuesta; después, sí.

## La esencia

- **Personajes que se reconocen.** Salen idénticos en todos los clips, porque cada clip parte de un cuadro armado con sus
  hojas de personaje. Si uno cambia de cara, de cuerpo o de ropa entre clips, el video se cae.
- **Drama de telenovela, dicho serio.** Los personajes lo viven en serio; la gracia es lo que son, y eso pesa en la
  historia. Qué drama va con cada elenco lo dice su archivo.

El resto —hablan ellos sin narrador, cámara casi quieta, gancho y cliffhanger— está en
[`NOVELA.md`](../video-base/NOVELA.md).

## Lo que no se negocia

- **Ningún personaje ni historia de otro canal**, y nunca la imagen de una persona real identificable.
- Lo que prohíbe el archivo del elenco.
- Lo común (créditos, texto en pantalla, carpeta del proyecto) está en [`NOVELA.md`](../video-base/NOVELA.md).

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Lo común está en
[`FORMATO.md`](../video-base/FORMATO.md) y el encuadre de las novelas en [`NOVELA.md`](../video-base/NOVELA.md).

- **`Formato: vertical`** (1080×1920): cuadros y clips en `9:16`. Los personajes se ven de cuerpo entero o de la
  rodilla para arriba, uno al lado del otro y al centro. Abajo queda aire para los subtítulos y la interfaz de
  TikTok. Lleva la portada de primer fotograma.
- **`Formato: horizontal`** (1920×1080): cuadros y clips en `16:9`. Los personajes van a los tercios, frente a
  frente, con el lugar a lo ancho. Así entran tres personajes sin achicarse.

Todo cuadro va en el formato del video: un cuadro vertical animado en horizontal sale recortado.

## La duración y la serie

- `Duración:` ([`DURACION.md`](../video-base/DURACION.md)) se reparte entre clips de 8 s y manda sobre la cuenta de escenas de
  la novela y de su elenco. Di cuántos clips son y cuánto cuestan antes de pedirlos.
- Sin la línea, de 65 a 90 s. **Se mide el video terminado**, con su portada:
  `python -I -B -X utf8 <skill>/scripts/medir.py out/<estilo>-<nombre>.mp4` (con `--dura <segundos>` si el usuario pidió otra
  cosa). Si no llega, dice cuántos segundos faltan y cuántos clips son: díselo al usuario y **no pidas ninguno hasta que diga
  que sí**, que cada uno gasta créditos. También avisa si la primera voz tarda, si todos los planos duran lo
  mismo o si la voz de una escena salta, y dice cómo arreglarlo en el Editor.
- `Serie:` ([`SERIES.md`](../video-base/SERIES.md)) da el tema; quién lo vive y cómo se ve los pone el elenco.

## Pasos

Los ocho pasos son los de [`NOVELA.md`](../video-base/NOVELA.md). Donde remite a la `SKILL.md` del estilo (la cuenta de
escenas, la hoja del personaje, el cierre del clip y la portada), lo dice el archivo del elenco.

**El `<estilo>` de `unir.py` (`--estilo`) y de `out/<estilo>-<nombre>.mp4`** es el nombre de la carpeta que contiene la
del proyecto: con `Carpeta: …/frutinovela/el-mango` es `frutinovela`; con `…/novela-clips/la-boda`, `novela-clips`. El
estudio y el Editor de Hermit buscan el video con ese nombre.

## La música, el ambiente y los golpes

Los clips salen con la voz y nada más: así, sin nada debajo, el video suena a pedazos. Con el primer montaje hecho, escribe
`banda.json` y corre `banda.py`; luego `unir.py` otra vez:

```json
{ "musica": [{ "desde": "esc-01", "tono": "enredo" }, { "desde": "esc-06", "tono": "tension" }], "golpes": ["esc-06"] }
```

`python -I -B -X utf8 <skill>/scripts/banda.py --en <carpeta del proyecto>`

- **El tono lo da la escena:** `tension`, `pena`, `enredo`, `calma` o `ninguno`. Cambia donde gira la historia, dos o tres veces
  como mucho. Si el usuario tiene una pista que puede usar, va en la carpeta y en `"pista"`.
- **Los golpes**, uno o dos: el giro y el final. Suenan distintos entre sí, y la música se queda casi sola justo antes.
- La música se escribe para lo que dura el video, sin vueltas que se repitan: crece con las escenas, vuelve distinta tras cada golpe y
  su último acorde cae con la última palabra. Si cambias cortes, corre `banda.py` otra vez para que siga cayendo ahí.
- Cada historia tiene su tonalidad, su tempo y su motivo, que salen de su título. Si no gusta, `"semilla": 2` da otra.
- La música queda bajo la voz y sube donde nadie habla. Las pistas se cambian en el Editor. Necesita NumPy: si falta, lo dice.
- Sin ella solo si el usuario no la quiere. No la oyes: díselo al entregar, para que la oiga él.

En un video largo, `larga.py armar` compone una sola para todo, con los tonos y los golpes de las partes. Si en alguna parte la
música es del usuario o la cambió en el Editor, cada una conserva la suya.

## Varias partes en un video largo

Dos partes o más de la misma historia, ya hechas y del mismo formato, se juntan en un solo video con capítulos. No genera nada:
usa sus clips, sus voces y sus subtítulos, y no toca sus carpetas. Va en una carpeta nueva, junto a las de las partes.

1. `python -I -B -X utf8 <skill>/scripts/larga.py nueva <carpeta> --titulo "<título>" <parte 1> <parte 2> …` escribe
   `larga.json`. Propone dejar fuera el repaso con que abre cada parte y el cierre que solo anuncia la siguiente. **Enséñale
   al usuario esa lista, con sus segundos, antes de armar**, y mírala tú: solo ve lo que se repite con las mismas palabras. Si una parte repite con otras lo que ya se vio, añade esa escena a `fuera`; si
   quitó algo que hace falta, sácala de ahí.
2. El `titulo` de cada capítulo dice qué pasa en él («La copia del sótano»); con uno vacío, repetido o «Parte 2» no se arma.
3. `larga.py armar <carpeta>` copia los clips, iguala el volumen de las partes, pone un fundido a negro entre capítulos y el
   título de cada uno al entrar, deja quieta la última cara un momento más, y dice el comando de `unir.py` que lo monta. Desde ahí se edita en el Editor como cualquier otro.
4. Mira cada título sobre su cuadro: si tapa una cara, ponle otra `"y"` a esa parte en `larga.json` (de 0 arriba a 1) y repite
   `armar`. Hazle su portada (paso 8) y corre `larga.py capitulos <carpeta>`: deja `capitulos.txt` para la descripción de YouTube, que
   pide tres capítulos o más de diez segundos. Si algo cambia en el Editor, córrelo otra vez.

Partes verticales y horizontales no se juntan: habría que recortar a los personajes. `medir.py`, con `--dura` y los segundos
que dijo `armar`. Al entregar, di cuánto dura y qué escenas quedaron fuera.
