---
name: novela-clips
description: Hace una novela en 3D, vertical (TikTok, Reels, Shorts) u horizontal (YouTube), de un minuto o dos, con un elenco a elegir, que son frutas con cuerpo humano (frutinovela), lenguajes y herramientas de programación (devnovela) o personajes propios del usuario. Hablan con sus propias voces y todo se genera en Google Flow con las cuentas del usuario. Los mismos personajes en todos los clips, un conflicto en el primer segundo y un final que pide la siguiente parte. Úsala cuando pidan una novela, una frutinovela, una devnovela, otro capítulo o la parte 2 de una que ya se hizo.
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
también si venía en el mensaje.

**Sus personajes viven siempre en la carpeta de la tabla**, contada desde la carpeta donde arrancas (la que contiene los
proyectos), aunque el proyecto esté en otra: donde [`NOVELA.md`](../video-base/NOVELA.md) dice `personajes/`, es esa. Ahí
están los de todas las novelas de ese elenco, con su `ELENCO.md`. **Antes de dibujar a uno, busca ahí si ya está**, y
úsalo como es. No muevas, no renombres ni copies esa carpeta; si no existe, créala.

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
- `Serie:` ([`SERIES.md`](../video-base/SERIES.md)) da el tema; quién lo vive y cómo se ve los pone el elenco.

## Pasos

Los ocho pasos son los de [`NOVELA.md`](../video-base/NOVELA.md). Donde remite a la `SKILL.md` del estilo (la cuenta de
escenas, la hoja del personaje, el cierre del clip y la portada), lo dice el archivo del elenco.

**El `<estilo>` de `unir.py` (`--estilo`) y de `out/<estilo>-<nombre>.mp4`** es el nombre de la carpeta que contiene la
del proyecto: con `Carpeta: …/frutinovela/el-mango` es `frutinovela`; con `…/novela-clips/la-boda`, `novela-clips`. El
estudio y el Editor de Hermit buscan el video con ese nombre.
