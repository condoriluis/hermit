# Un video en inglés

Se lee cuando el mensaje trae `Idioma: inglés (en)`. Todo lo de [`SKILL.md`](SKILL.md) vale igual; aquí, solo lo que
cambia. Qué parte de una pieza sigue su idioma y cuál no: [`IDIOMA.md`](../video-base/IDIOMA.md).

**Pon `"idioma": "en"` arriba en `momentos.json`.** De ahí lo toman la plantilla (cifras, meses, el botón y la tarjeta del
cierre), los subtítulos, `hacer.py` y la portada con IA, que pide su título en inglés. Sin él, todo sale en
español. Los nombres de archivos, las claves del JSON y la línea `Corte de datos: …` de `guion.md` se quedan en español:
los leen los programas.

**Hoy, solo hasta `hacer.py --revisa`.** La voz en inglés todavía no se puede medir palabra por palabra: no pidas ninguna,
que se paga, y díselo al usuario.

## El guion

Se piensa en inglés desde la primera frase, para alguien de Estados Unidos (o de donde diga `habla`): su comida, su tienda,
su dinero, su sistema (millas, libras, °F). Un chiste traducido no hace gracia. Al `guionista`, si lo usas, dile que escriba
en inglés y pásale estos ejemplos, no los de `SKILL.md`.

- **El gancho**, de menos de diez palabras y contra lo que se cree: «Your cutting board is dirtier than your toilet.» detiene;
  «Today we're talking about kitchen bacteria.» no.
- **La situación concreta**: «You're in line at the grocery store, cart full, and your card gets declined.» se reconoce; «You are at a
  store.» no.
- **El remate**, seco y al final de la frase: «Your phone remembers everywhere you've been. So does your ex.»
- **En cadena**: «So you change the password. But they already have your email. So…»
- **Como se habla**: con contracciones («you're», «it's», «don't»), verbos cortos y en voz activa. «Your bank won't text you
  a link», no «Text messages containing links are not sent by your bank».
- **No lo anuncies**: nada de «Did you know…», «Here's the crazy part», «Let that sink in» ni «But wait, there's more».
- **El final**: vuelve al gancho, y luego a alguien concreto: «Send this to the friend who still uses one password for
  everything.»

## Cuánto dura y cuánto se lee

- Cuenta 3.4 palabras por segundo, como en español (`--dura` usa lo mismo). En inglés no está medido: al entregar el primero,
  compara lo que duró con lo pedido y díselo al usuario.
- Lo que se lee va igual de corto: el titular, de dos a cinco palabras; una `prueba`, diez como mucho; un `pie`, de dos a
  cuatro. Un título va como una frase («Your router is lying»), no Con Cada Palabra En Mayúscula.

## Las cifras

En el guion van en letra, como se dicen; en los subtítulos salen solas en cifra (`subtitulos.py`):

| En `guion.md` | Se ve |
|---|---|
| sixty-nine percent | 69% |
| one point five million dollars | $1.5 million |
| twelve thousand five hundred people | 12,500 people |
| in nineteen eighty-four | in 1984 |
| in twenty twenty-six | in 2026 |
| the nineteen nineties | the 1990s |
| at seven forty | at 7:40 |

Con guion del veintiuno al noventa y nueve («sixty-nine»). «A couple hundred» o «a dozen» se dicen, pero no como dato.

En las tarjetas escríbelas ya así: `69%` (sin espacio), `$12,500`, `$1.5 million`, `3.5` (punto decimal), `€8`, `4 in`, y las
fechas `July 4, 2026` o `Jul 2026`. La `fuente` se queda como se llama («J Allergy Clin Immunol Pract · 2018»); una cita que no
está en inglés va traducida.

## En `momentos.json`

```json
{ "palabra": "sixty-nine percent", "cosa": "phone", "pose": "susto",
  "tarjeta": { "tipo": "cifra", "valor": "69%", "nota": "clicked the fake link", "fuente": "2025 phishing test" } }
```

- `palabra`, `no` y `subraya` son palabras del guion, así que van en inglés. `tipo`, `pose`, `accion`, `camara` y los colores,
  en español, como siempre.
- **Los textos de un modelo**: escribe en `props` todos los que enseñe (`mensaje`, `de`, `hora`… de `modelos.py lista`). El que
  dejes sin escribir sale como lo trae el modelo, casi siempre en español.
- En una pieza propia, los textos en inglés y las cifras con `numero` de `src/idioma.ts` ([`KIT.md`](KIT.md)).

`hacer.py --revisa` para si queda una palabra fija o una cifra en español, y dice dónde está y qué va ahí. Solo conoce esas:
que todo lo demás esté en inglés lo miras tú.

## El cierre

La última frase es `cierre.frase_en` de la marca, y sin ella `hacer.py --revisa` para. Propón una en inglés, enséñasela al
usuario y guárdala, sin tocar `frase`, la de sus videos en español:

```
python -B -X utf8 <skill>/scripts/marca.py guardar '{"cierre": {"frase_en": "For more like this, follow me on Instagram."}}'
```

Una invitación corta y con el verbo de esa red: «follow me on TikTok», «subscribe on YouTube», «join my Telegram channel».
El nombre de la cuenta no se traduce. Quien tiene un canal aparte en inglés usa otra marca ([`MARCA.md`](MARCA.md)), con la
misma en `frase` y en `frase_en`.
