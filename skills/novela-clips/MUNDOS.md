# Los mundos

El mundo es de qué está hecho todo lo que no es un personaje: el material, la luz, la paleta y el lente. Sirve para cualquier
elenco. Lo decide la historia, no el gusto ni la costumbre: dos novelas seguidas con conflictos distintos no se ven igual.

## Elegirlo

1. Di en una frase de qué va el conflicto y busca abajo el mundo que le toca. Si le van dos, el que no lleve la novela de al
   lado.
2. Guárdalo en `elenco.json`: `{ "elenco": "<id>", "mundo": "<id>" }`.
3. Copia igual su párrafo en inglés en el pedido de **cada lugar** (paso 4) y **cada cuadro** (paso 5). No en la hoja del
   personaje: su material y sus colores son suyos, y así sirve en la novela siguiente aunque cambie el mundo.
4. En el cuadro, tras el párrafo: `The characters keep their own materials, colors and clothes exactly as in the reference
   sheets; only the light of the scene falls on them.`

- **Otra parte de la misma novela** lleva el mismo mundo: copia el `elenco.json` y añádele `"aspecto_fijo": true`.
- **Una novela de antes**, sin `mundo` en su `elenco.json`, sigue como estaba: sus lugares y su luz salen de sus cuadros. No le
  pongas uno.
- **Si el usuario pide otro**, descríbelo tú en inglés con las mismas cuatro cosas (material, luz, paleta y lente), en
  `guion.md`, y pon `"mundo": "propio"`. Nunca con el nombre de un estudio, una película ni un artista: se dice lo que se ve.

`python -I -B -X utf8 <skill>/scripts/revisar.py` avisa si un video de al lado lleva el mismo.

## `taller`

Todo hecho a mano, en miniatura. **Para** los enredos, la comedia, los celos tontos y los que se quieren aunque se peleen.

```text
Handmade miniature set: walls of brushed plaster, furniture of raw balsa wood with visible glue marks, felt curtains, thread
and buttons as details. Soft practical light from tiny warm bulbs plus a large diffused window on the left, gentle shadows.
Palette: oatmeal, moss green, brick and a touch of mustard. 50 mm look at eye level, shallow depth of field, fine dust in the air.
```

## `patio`

Una casa familiar a mediodía. **Para** herencias, suegras, hijos que aparecen, bodas y secretos de familia.

```text
A sun-bleached family courtyard house: lime-washed walls with worn corners, hand-painted ceramic tiles, clay pots, linen drying
on a rope, woven cane chairs. Hard noon sunlight from the upper right with crisp leaf shadows, warm light bouncing from the
floor. Palette: chalk white, terracotta, cobalt and dusty olive. 35 mm look at chest level, everything in focus.
```

## `lluvia`

La calle de noche, después de llover. **Para** la traición, la huida, la amenaza y lo que se hace a escondidas.

```text
A narrow city street and its interiors at night after the rain: wet asphalt, enamel shop shutters, fogged glass, chipped
painted metal. One amber street lamp as key light behind the characters, cool teal fill from the front, clear reflections on
the ground, light mist. Faces stay readable. Palette: ink blue, deep teal, amber and one red accent. 50 mm look, low angle.
```

## `cristal`

Donde manda alguien. **Para** el dinero, el despido, la auditoría, la empresa y el que cae desde arriba.

```text
A cold, orderly high-rise interior: frosted glass partitions, brushed aluminium, pale stone floor, a single heavy dark wood
table. Flat overcast daylight from floor-to-ceiling windows, long soft reflections, no warm lamps. Palette: fog gray, bone,
petrol green and black, with color only on the characters. 40 mm look, symmetrical framing, straight verticals.
```

## `papel`

Un teatro de papel recortado. **Para** la leyenda, la venganza antigua, la promesa, el castigo y el cuento que se repite.

```text
A layered paper theater: scenery of thick cut cardstock in five or six planes with visible edges and slight curls, folded paper
trees and houses, thread holding a paper moon. Warm backlight glowing through the sheets, clear shadows between planes.
Palette: cream, midnight blue, vermilion and old gold. 60 mm look, frontal, the planes separate as the scene goes deeper.
```
