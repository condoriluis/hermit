# Un short en inglés

Se lee cuando el mensaje trae `Idioma: inglés (en)`. Todo lo de [`SKILL.md`](SKILL.md) vale igual; aquí, solo lo que
cambia. Qué parte de una pieza sigue su idioma y cuál no: [`IDIOMA.md`](../video-base/IDIOMA.md).

**Pon `idioma: "en"` arriba en `FICHA`, en `src/ficha.ts`**, antes de escribir nada más:

```ts
export const FICHA: Ficha = {
  idioma: "en",
  lugar: "costa",
```

De ahí lo toman la plantilla (dónde se corta un subtítulo, el papel de la patente, los nombres de los planos en el Editor)
y el revisor. Sin él, todo sale en español. Los nombres de archivos y las claves de la ficha se quedan en español: los leen
los programas.

**Hoy, solo hasta la ficha.** La voz en inglés todavía no se puede medir palabra por palabra: no pidas ninguna, que se paga,
y díselo al usuario.

## El guion

Se piensa en inglés desde la primera frase, para alguien de Estados Unidos: sus medidas (pies, millas, °F), su dinero, lo
que ya le suena. Las reglas de la historia son las mismas; así se oyen en inglés:

- **La primera frase**, de menos de 15 palabras y con alguien haciendo algo raro: «A soldier is still fighting World War
  Two. It ended 29 years ago.» detiene; «Today I'm going to tell you about a Japanese soldier.» no.
- **En presente y en voz activa**: «Planes drop leaflets. He thinks it's a trick.», no «Leaflets were dropped by planes».
- **Un sustantivo que se ve en cada frase**, porque cada una lleva su plano: «leaflets», «jungle», «rifle», no «the
  situation» ni «his circumstances».
- **El giro**, corto y con su «so» o su «but»: «So they send the one man he'll obey: his old commander.»
- **Como se habla**: con contracciones («it's», «he'll», «didn't») y verbos cortos («shows up», no «arrives at the location»).
- **No lo anuncies**: nada de «Did you know…», «Here's the crazy part», «You won't believe…» ni «But wait».
- **El cierre**, una frase que se pueda citar y que lleve de vuelta al primer plano: «The war was over. His orders weren't.»
  Ni «The end» ni «Follow for more», salvo que el usuario pida invitar a su cuenta: entonces, una frase corta al final,
  «Follow me for more true stories.»

El título de `guion.md` también va en inglés y como una frase («The soldier who didn't stop»), no Con Cada Palabra En
Mayúscula.

## Cuánto dura y cuánto se lee

- De 90 a 115 palabras para 32–44 s, como en español; «don't» cuenta como una. En inglés no está medido: al entregar el
  primero, compara lo que duró con lo pedido y díselo al usuario.
- Con `Duración: 65 a 90 s`, de 200 a 230 palabras y la estructura larga de [`SKILL.md`](SKILL.md).
- Los subtítulos van de tres en tres palabras, en mayúsculas y enormes: prefiere la palabra corta («fake», no
  «counterfeit»). En horizontal, hasta cinco. Se cortan solos en la coma y al final de la frase, no en «Dr.» ni en «U.S.».

## Las cifras

Pocas en todo el short. En el guion y en los carteles van con cifras, como en español: es lo que se comprueba contra
`fuentes/investigacion.md`, y con palabras («twelve thousand») nadie lo ve. Escritas como en Estados Unidos: `1974`, `69%` (sin
espacio), `$1.5 million`, `12,500`, `3.5` (punto decimal), `€8`, `March 9, 1974`. Los `Dato` de la investigación, también en
inglés y con la misma escritura.

## En la ficha y en el mundo

- Los `id` de actores y puntos, en inglés («soldier», «leaflet»): se leen en el carril de escenas del Editor («soldier ·
  close-up»). `tipo`, `pose`, `sala`, `angulo`, `mov` y los lugares del catálogo, en español, como siempre.
- Los letreros de cada lugar salen ya en inglés; los que cambies con `rotulos`, y los de un `Cartel`, escríbelos en inglés:
  `lineas={["LOST DOG", "Reward: $50"]}`. El letrero de un lugar de verdad se queda
  como es, como el del almacén griego.
- La portada: de dos a cinco palabras en inglés («He never got the memo»), y en el pedido de su imagen,
  `title text in English`.

## La revisión

Con el guion y la ficha escritos, antes de la voz, dentro del proyecto:

```
python -B -X utf8 scripts/idioma.py
```

Para si queda una palabra fija o una cifra en español en `guion.md`, en los subtítulos o en un cartel, y dice dónde está y qué
va ahí. `npm run revisar` y `declarar.py` lo vuelven a correr. Solo conoce esas palabras, y solo los carteles con su texto
escrito ahí mismo: que todo lo demás esté en inglés lo miras tú.
